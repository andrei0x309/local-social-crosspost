import type { IMainStore } from '../../types/store'
import type { TPlatform } from '../../types/web3-posting'
import type { Ref } from 'vue'
import { getStoredLensAccount } from './local-posting-storage'
import { isBufferConnected } from './buffer'
import { readSecret, removeSecret, writeSecret } from './secret-storage'
import { getLocalThreadsConnection } from './local-threads'
import { getLocalFarcasterConnection } from './local-farcaster'
import { getLocalMastodon } from './local-mastodon'

export const BLUESKY_SERVICE_URL = 'https://bsky.social'
export const LOCAL_ACCOUNTS_KEY = 'localcrosspost.local-posting-accounts'

export const LOCAL_POSTING_PLATFORMS: TPlatform[] = ['x', 'threads', 'bsky', 'mastodon', 'farcaster', 'lens']

interface BlueskySession {
    did: string
    handle: string
    accessJwt: string
    refreshJwt: string
    identifier?: string
    appPassword?: string
}

interface LocalPostingAccounts {
    bsky?: BlueskySession
}

interface BlueskyBlob {
    $type: 'blob'
    ref: { $link: string }
    mimeType: string
    size: number
}

interface BlueskyPostRef {
    uri: string
    cid: string
}

class BlueskyApiError extends Error {
    constructor(message: string, readonly status: number, readonly code?: string) {
        super(message)
    }
}

const readLocalAccounts = async (): Promise<LocalPostingAccounts> => {
    const stored = await readSecret(LOCAL_ACCOUNTS_KEY)
    const parsed = JSON.parse(stored ?? '{}') as LocalPostingAccounts
    return parsed.bsky ? { bsky: parsed.bsky } : {}
}

export const getStoredBlueskyHandle = async () => (await readLocalAccounts()).bsky?.handle

const saveLocalAccounts = async (accounts: LocalPostingAccounts) => {
    if (Object.keys(accounts).length === 0) {
        await removeSecret(LOCAL_ACCOUNTS_KEY)
        return
    }
    await writeSecret(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts))
}

const readSession = async () => {
    const session = (await readLocalAccounts()).bsky
    if (!session?.accessJwt || !session.refreshJwt || !session.did) {
        throw new Error('Connect a Bluesky account before posting.')
    }
    return session
}

const writeSession = async (session: BlueskySession) => {
    const accounts = await readLocalAccounts()
    accounts.bsky = session
    await saveLocalAccounts(accounts)
}

export const restoreLocalPostingConnections = async (store: IMainStore) => {
    const accounts = await readLocalAccounts()
    const connected = !!accounts.bsky
    const lensConnected = Boolean(await getStoredLensAccount())
    store.userData.connected = {
        ...store.userData.connected,
        mastodon: Boolean(await getLocalMastodon()),
        farcaster: Boolean(await getLocalFarcasterConnection()),
        threads: Boolean(await getLocalThreadsConnection()),
        bsky: connected,
        lens: lensConnected,
        x: await isBufferConnected()
    }
}

const responseError = async (response: Response) => {
    let message = `${response.status} ${response.statusText}`.trim()
    let code: string | undefined
    try {
        const body = await response.json() as { message?: string; error?: string }
        code = body.error
        message = body.message ?? body.error ?? message
    } catch {
        // Keep the HTTP status when the provider does not return JSON.
    }
    return new BlueskyApiError(message, response.status, code)
}

const refreshSession = async (session: BlueskySession) => {
    const response = await fetch(`${BLUESKY_SERVICE_URL}/xrpc/com.atproto.server.refreshSession`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.refreshJwt}` }
    })
    if (!response.ok) {
        const error = await responseError(response)
        if ([400, 401].includes(error.status) && session.appPassword) {
            const renewed = await createSession(
                session.identifier || session.handle,
                session.appPassword
            )
            if (renewed.did !== session.did) throw new Error('Bluesky returned a different account. Reconnect your account.')
            await writeSession(renewed)
            return renewed
        }
        throw error
    }
    const refreshed = await response.json() as BlueskySession
    if (!refreshed.accessJwt || !refreshed.refreshJwt || (refreshed.did && refreshed.did !== session.did)) {
        throw new Error('Bluesky returned an invalid refreshed session.')
    }
    const nextSession = { ...session, ...refreshed }
    await writeSession(nextSession)
    return nextSession
}

const createSession = async (identifier: string, appPassword: string): Promise<BlueskySession> => {
    const response = await fetch(`${BLUESKY_SERVICE_URL}/xrpc/com.atproto.server.createSession`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json;charset=utf-8' },
        body: JSON.stringify({ identifier, password: appPassword })
    })
    if (!response.ok) throw await responseError(response)

    const session = await response.json() as BlueskySession
    if (!session.did || !session.handle || !session.accessJwt || !session.refreshJwt) {
        throw new Error('Bluesky returned an incomplete session.')
    }
    return { ...session, identifier, appPassword }
}

const authenticatedRequest = async (path: string, init: RequestInit = {}) => {
    let session = await readSession()
    const send = (accessJwt: string) => {
        const headers = new Headers(init.headers)
        headers.set('Authorization', `Bearer ${accessJwt}`)
        return fetch(`${BLUESKY_SERVICE_URL}/xrpc/${path}`, {
            ...init,
            headers
        })
    }

    let response = await send(session.accessJwt)
    let failure = response.ok ? undefined : await responseError(response)
    if (failure && (failure.status === 401 || failure.code === 'ExpiredToken')) {
        try {
            session = await refreshSession(session)
        } catch (error) {
            if (error instanceof BlueskyApiError && [400, 401].includes(error.status)) {
                throw new Error('Your Bluesky session expired. Reconnect your account and try again.')
            }
            throw new Error(`Could not refresh your Bluesky session. ${error instanceof Error ? error.message : 'Check your connection and try again.'}`)
        }
        response = await send(session.accessJwt)
        failure = response.ok ? undefined : await responseError(response)
    }
    if (failure) throw failure
    return response
}

export const submitBlueskyPost = async ({
    content,
    media = [],
    reply
}: {
    content: string
    media?: Array<{ bsky?: unknown }>
    reply?: { root: BlueskyPostRef; parent: BlueskyPostRef }
}): Promise<BlueskyPostRef> => {
    const imageBlobs = media
        .map((item) => item.bsky)
        .filter((item): item is Blob => typeof Blob !== 'undefined' && item instanceof Blob)

    if (imageBlobs.length > 4) throw new Error('Bluesky posts support up to four images.')
    if (imageBlobs.some((image) => !image.type.startsWith('image/'))) {
        throw new Error('Bluesky video attachments are not supported yet; attach images only.')
    }

    const uploadedImages: Array<{ alt: string; image: BlueskyBlob }> = []
    for (const image of imageBlobs) {
        const response = await authenticatedRequest('com.atproto.repo.uploadBlob', {
            method: 'POST',
            headers: { 'Content-Type': image.type || 'application/octet-stream' },
            body: image
        })
        const body = await response.json() as { blob?: BlueskyBlob }
        if (!body.blob) throw new Error('Bluesky did not return an uploaded image.')
        uploadedImages.push({ alt: '', image: body.blob })
    }

    const record: Record<string, unknown> = {
        $type: 'app.bsky.feed.post',
        text: content,
        createdAt: new Date().toISOString()
    }
    if (uploadedImages.length) {
        record.embed = {
            $type: 'app.bsky.embed.images',
            images: uploadedImages
        }
    }
    if (reply) record.reply = reply

    const response = await authenticatedRequest('com.atproto.repo.createRecord', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            repo: (await readSession()).did,
            collection: 'app.bsky.feed.post',
            record
        })
    })
    const result = await response.json() as BlueskyPostRef
    if (!result.uri || !result.cid) throw new Error('Bluesky did not return the created post.')
    return result
}

export const disconnectBlueSky = async ({
    store,
    stackAlertError,
    stackAlertSuccess,
    isDisconnectFromBlueSky,
    isConnectedToBsky,
}: {
    store: IMainStore
    stackAlertError: (msg: string) => void
    stackAlertSuccess: (msg: string) => void
    isDisconnectFromBlueSky: Ref<boolean>
    isConnectedToBsky: Ref<boolean>
    apiBase?: string
}) => {
    if (isDisconnectFromBlueSky.value) return
    isDisconnectFromBlueSky.value = true
    try {
        const accounts = await readLocalAccounts()
        delete accounts.bsky
        await saveLocalAccounts(accounts)
        if (store.userData.connected) store.userData.connected.bsky = false
        isConnectedToBsky.value = false
        stackAlertSuccess('Disconnected from Bluesky. Its session was removed from this device.')
        return true
    } catch (error) {
        console.error('Disconnect Bluesky:', error)
        stackAlertError('Could not remove the local Bluesky session.')
        return false
    } finally {
        isDisconnectFromBlueSky.value = false
    }
}

export const connectBlueSky = async ({
    store,
    bskyUser,
    bskyAppPassword,
    stackAlertError,
    stackAlertSuccess,
    isConnectedToBsky,
    isConnectToBsky,
    settingsModal
}: {
    store: IMainStore
    bskyUser: string
    bskyAppPassword: string
    stackAlertError: (msg: string) => void
    stackAlertSuccess: (msg: string) => void
    apiBase?: string
    isConnectedToBsky: Ref<boolean>
    isConnectToBsky: Ref<boolean>
    settingsModal: Ref<boolean>
}) => {
    if (isConnectToBsky.value) return
    isConnectToBsky.value = true
    try {
        const session = await createSession(bskyUser, bskyAppPassword)
        await writeSession(session)
        if (store.userData.connected) store.userData.connected.bsky = true
        isConnectedToBsky.value = true
        stackAlertSuccess(`Connected to Bluesky as @${session.handle}.`)
        settingsModal.value = false
        return true
    } catch (error) {
        console.error('Connect Bluesky:', error)
        stackAlertError(error instanceof Error ? `Could not connect to Bluesky: ${error.message}` : 'Could not connect to Bluesky.')
        return false
    } finally {
        isConnectToBsky.value = false
    }
}
