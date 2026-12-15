import { readSecret, removeSecret, writeSecret } from './secret-storage'

export const LENS_AUTH_SESSION_KEY = 'localcrosspost.lens-auth-session'

export interface LensAuthSession {
    accountAddress: string
    walletAddress: string
    accessToken: string
    refreshToken: string
    accountHandle?: string
    accountName?: string
    accountAvatarUrl?: string
}
export interface StoredLensAccountProfile {
    address: string
    handle?: string
    name?: string
    avatarUrl?: string
}

export const getStoredLensAuthSession = async (): Promise<LensAuthSession | undefined> => {
    const stored = await readSecret(LENS_AUTH_SESSION_KEY)
    if (!stored) return undefined

    try {
        const session = JSON.parse(stored) as Partial<LensAuthSession>
        if (
            typeof session.accountAddress !== 'string'
            || typeof session.walletAddress !== 'string'
            || typeof session.accessToken !== 'string'
            || typeof session.refreshToken !== 'string'
        ) {
            throw new Error('The saved Lens session is incomplete.')
        }
        return {
            accountAddress: session.accountAddress,
            walletAddress: session.walletAddress,
            accessToken: session.accessToken,
            refreshToken: session.refreshToken,
            ...(typeof session.accountHandle === 'string' ? { accountHandle: session.accountHandle } : {}),
            ...(typeof session.accountName === 'string' ? { accountName: session.accountName } : {}),
            ...(typeof session.accountAvatarUrl === 'string' ? { accountAvatarUrl: session.accountAvatarUrl } : {})
        }
    } catch (error) {
        throw new Error('The saved Lens session is unreadable.', { cause: error })
    }
}

export const saveLensAuthSession = async (session: LensAuthSession) => {
    await writeSecret(LENS_AUTH_SESSION_KEY, JSON.stringify(session))
}

export const clearLensAuthSession = async () => {
    await removeSecret(LENS_AUTH_SESSION_KEY)
}

export const getStoredLensAccount = async () => (await getStoredLensAuthSession())?.accountAddress || ''

export const getStoredLensAccountProfile = async (): Promise<StoredLensAccountProfile | undefined> => {
    const session = await getStoredLensAuthSession()
    if (!session) return undefined

    return {
        address: session.accountAddress,
        ...(session.accountHandle ? { handle: session.accountHandle } : {}),
        ...(session.accountName ? { name: session.accountName } : {}),
        ...(session.accountAvatarUrl ? { avatarUrl: session.accountAvatarUrl } : {})
    }
}
