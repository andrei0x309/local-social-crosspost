import type { IMainStore } from '../../types/store'

const X_API_BASE = (import.meta.env.VITE_X_API_BASE || '/api/x').replace(/\/$/, '')
const X_CLIENT_ID = import.meta.env.VITE_X_CLIENT_ID
const LOCAL_ACCOUNTS_KEY = 'yup-live.local-posting-accounts'
const PENDING_AUTH_KEY = 'yup-live.twitter-oauth-pending'
const X_SCOPES = ['tweet.read', 'tweet.write', 'users.read', 'media.write', 'offline.access']

interface TwitterSession {
    accessToken: string
    refreshToken: string
    userId: string
    username: string
    expiresAt: number
}

interface LocalPostingAccounts {
    twitter?: TwitterSession
    [platform: string]: unknown
}

interface TwitterOAuthOptions {
    redirectUri: string
    openUrl?: (url: string) => Promise<unknown> | unknown
}

interface TwitterTokenResponse {
    access_token: string
    refresh_token?: string
    expires_in: number
}

const readAccounts = (): LocalPostingAccounts => {
    const stored = localStorage.getItem(LOCAL_ACCOUNTS_KEY)
    if (!stored) return {}
    return JSON.parse(stored) as LocalPostingAccounts
}

const writeAccounts = (accounts: LocalPostingAccounts) => {
    if (Object.keys(accounts).length === 0) localStorage.removeItem(LOCAL_ACCOUNTS_KEY)
    else localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts))
}

const apiRequest = async (path: string, init: RequestInit = {}, accessToken?: string) => {
    const headers = new Headers(init.headers)
    if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`)
    const response = await fetch(`${X_API_BASE}${path}`, { ...init, headers })
    if (!response.ok) {
        let message = `${response.status} ${response.statusText}`.trim()
        try {
            const body = await response.json() as {
                detail?: string
                title?: string
                errors?: Array<{ message?: string }>
            }
            message = body.detail ?? body.title ?? body.errors?.[0]?.message ?? message
        } catch {
            // Keep the HTTP status when X returns a non-JSON error.
        }
        throw new XApiError(message, response.status)
    }
    return response
}

class XApiError extends Error {
    constructor(message: string, readonly status: number) {
        super(message)
    }
}

const randomBase64Url = (byteLength: number) => {
    const bytes = crypto.getRandomValues(new Uint8Array(byteLength))
    let binary = ''
    bytes.forEach((byte) => { binary += String.fromCharCode(byte) })
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const createCodeChallenge = async (verifier: string) => {
    if (!crypto.subtle) throw new Error('Secure OAuth is unavailable in this browser context.')
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
    let binary = ''
    new Uint8Array(digest).forEach((byte) => { binary += String.fromCharCode(byte) })
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const getTwitterSession = () => {
    const session = readAccounts().twitter
    if (!session?.accessToken || !session.refreshToken || !session.userId) {
        throw new Error('Connect an X account before posting.')
    }
    return session
}

const storeTwitterSession = (session: TwitterSession) => {
    const accounts = readAccounts()
    accounts.twitter = session
    writeAccounts(accounts)
}

const refreshTwitterSession = async (session: TwitterSession) => {
    if (!X_CLIENT_ID) throw new Error('VITE_X_CLIENT_ID is not configured.')
    const form = new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: session.refreshToken,
        client_id: X_CLIENT_ID
    })
    const response = await apiRequest('/2/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString()
    })
    const token = await response.json() as TwitterTokenResponse
    if (!token.access_token || !token.refresh_token) {
        throw new Error('X did not return a refreshable user session.')
    }
    const refreshed = {
        ...session,
        accessToken: token.access_token,
        refreshToken: token.refresh_token,
        expiresAt: Date.now() + token.expires_in * 1000
    }
    storeTwitterSession(refreshed)
    return refreshed
}

const authenticatedXRequest = async (path: string, init: RequestInit = {}) => {
    let session = getTwitterSession()
    try {
        return await apiRequest(path, init, session.accessToken)
    } catch (error) {
        if (!(error instanceof XApiError) || error.status !== 401) throw error
        try {
            session = await refreshTwitterSession(session)
        } catch (error) {
            if (error instanceof XApiError && [400, 401].includes(error.status)) {
                const accounts = readAccounts()
                delete accounts.twitter
                writeAccounts(accounts)
                throw new Error('Your X session expired. Reconnect your account and try again.')
            }
            throw error
        }
    }
    return apiRequest(path, init, session.accessToken)
}

export const linkTwitter = async (options: TwitterOAuthOptions) => {
    if (!X_CLIENT_ID) return { error: true, msg: 'Set VITE_X_CLIENT_ID to enable X account connections.' }
    if (!options.redirectUri) return { error: true, msg: 'X OAuth redirect URI is not configured.' }

    try {
        const state = randomBase64Url(32)
        const verifier = randomBase64Url(64)
        const challenge = await createCodeChallenge(verifier)
        const pending = {
            state,
            verifier,
            redirectUri: options.redirectUri,
            createdAt: Date.now()
        }
        localStorage.setItem(PENDING_AUTH_KEY, JSON.stringify(pending))

        const authorize = new URL('https://x.com/i/oauth2/authorize')
        authorize.search = new URLSearchParams({
            response_type: 'code',
            client_id: X_CLIENT_ID,
            redirect_uri: options.redirectUri,
            scope: X_SCOPES.join(' '),
            state,
            code_challenge: challenge,
            code_challenge_method: 'S256'
        }).toString()

        if (options.openUrl) await options.openUrl(authorize.toString())
        else window.location.assign(authorize.toString())
        return { error: false, pending: true, msg: 'Continue authorization with X.' }
    } catch (error) {
        console.error('Start X authorization:', error)
        return {
            error: true,
            msg: error instanceof Error ? error.message : 'Could not start X authorization.'
        }
    }
}

export const completeTwitterOAuth = async (callbackUrl: string, store?: IMainStore) => {
    const callback = new URL(callbackUrl)
    const pendingRaw = localStorage.getItem(PENDING_AUTH_KEY)
    if (!pendingRaw) throw new Error('The X OAuth callback is incomplete or expired.')

    const pending = JSON.parse(pendingRaw) as {
        state: string
        verifier: string
        redirectUri: string
        createdAt: number
    }
    const expectedRedirect = new URL(pending.redirectUri)
    if (
        callback.protocol !== expectedRedirect.protocol
        || callback.host !== expectedRedirect.host
        || callback.pathname !== expectedRedirect.pathname
    ) {
        localStorage.removeItem(PENDING_AUTH_KEY)
        throw new Error('X returned to an unexpected authorization URL.')
    }

    const state = callback.searchParams.get('state')
    if (!state || pending.state !== state || Date.now() - pending.createdAt > 10 * 60 * 1000) {
        localStorage.removeItem(PENDING_AUTH_KEY)
        throw new Error('X authorization state did not match. Please connect again.')
    }

    const callbackError = callback.searchParams.get('error')
    localStorage.removeItem(PENDING_AUTH_KEY)
    if (callbackError) {
        throw new Error(callback.searchParams.get('error_description') ?? callbackError)
    }

    const code = callback.searchParams.get('code')
    if (!code) throw new Error('The X OAuth callback is incomplete or expired.')
    if (!X_CLIENT_ID) throw new Error('VITE_X_CLIENT_ID is not configured.')

    const form = new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: pending.redirectUri,
        code_verifier: pending.verifier,
        client_id: X_CLIENT_ID
    })
    const tokenResponse = await apiRequest('/2/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString()
    })
    const token = await tokenResponse.json() as TwitterTokenResponse
    if (!token.access_token || !token.refresh_token) {
        throw new Error('X did not issue a refreshable session. Ensure offline.access is enabled.')
    }

    const profileResponse = await apiRequest(
        '/2/users/me?user.fields=name,username',
        { method: 'GET' },
        token.access_token
    )
    const profile = await profileResponse.json() as {
        data?: { id?: string; username?: string }
    }
    if (!profile.data?.id || !profile.data.username) {
        throw new Error('X did not return the authorized account profile.')
    }

    storeTwitterSession({
        accessToken: token.access_token,
        refreshToken: token.refresh_token,
        userId: profile.data.id,
        username: profile.data.username,
        expiresAt: Date.now() + token.expires_in * 1000
    })
    if (store?.userData.connected) store.userData.connected.twitter = true
    return profile.data.username
}

export const submitTwitterPost = async ({
    content,
    media = [],
    replyTo
}: {
    content: string
    media?: Array<{ twitter?: unknown }>
    replyTo?: string
}) => {
    const mediaBlobs = media
        .map((item) => item.twitter)
        .filter((item): item is Blob => typeof Blob !== 'undefined' && item instanceof Blob)
    if (mediaBlobs.length > 4) throw new Error('X posts support up to four images.')

    const mediaIds: string[] = []
    for (const image of mediaBlobs) {
        if (!['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(image.type)) {
            throw new Error('X supports JPEG, PNG, GIF, or WebP images only.')
        }
        if (image.size > 5 * 1024 * 1024) throw new Error('X image uploads must be 5 MB or smaller.')
        const form = new FormData()
        form.append('media', image, image instanceof File ? image.name : 'upload')
        form.append('media_category', 'tweet_image')
        const response = await authenticatedXRequest('/2/media/upload', {
            method: 'POST',
            body: form
        })
        const result = await response.json() as { data?: { id?: string } }
        if (!result.data?.id) throw new Error('X did not return an uploaded media ID.')
        mediaIds.push(result.data.id)
    }

    const body: Record<string, unknown> = { text: content }
    if (mediaIds.length) body.media = { media_ids: mediaIds }
    if (replyTo) body.reply = { in_reply_to_tweet_id: replyTo }
    const response = await authenticatedXRequest('/2/tweets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    })
    const result = await response.json() as { data?: { id?: string; text?: string } }
    if (!result.data?.id) throw new Error('X did not return the created post.')
    return { id: result.data.id, text: result.data.text ?? content }
}

export const unlinkTwitter = async (store: IMainStore) => {
    let accounts: LocalPostingAccounts
    try {
        accounts = readAccounts()
    } catch (error) {
        console.error('Read local X session:', error)
        return { error: true, msg: 'Could not read the local X session.' }
    }
    const session = accounts.twitter
    delete accounts.twitter
    try {
        writeAccounts(accounts)
    } catch (error) {
        console.error('Remove local X session:', error)
        return { error: true, msg: 'Could not remove the local X session.' }
    }
    if (store.userData.connected) store.userData.connected.twitter = false
    if (!session) return { error: false, msg: 'X session removed from this device.' }
    if (!X_CLIENT_ID) {
        return {
            error: true,
            msg: 'X session removed locally, but remote revocation was skipped because VITE_X_CLIENT_ID is missing.'
        }
    }

    try {
        const form = new URLSearchParams({
            token: session.refreshToken,
            token_type_hint: 'refresh_token',
            client_id: X_CLIENT_ID
        })
        await apiRequest('/2/oauth2/revoke', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: form.toString()
        })
        return { error: false, msg: 'X session removed from this device and revoked.' }
    } catch (error) {
        console.error('Revoke X session:', error)
        return {
            error: true,
            msg: 'X session removed locally, but remote revocation failed. Revoke Yup Live in X connected apps.'
        }
    }
}
