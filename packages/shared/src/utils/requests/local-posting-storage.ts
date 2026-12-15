export const LENS_ACCOUNT_KEY = 'localcrosspost.lens-account'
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

export const getStoredLensAuthSession = (): LensAuthSession | undefined => {
    const stored = localStorage.getItem(LENS_AUTH_SESSION_KEY)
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
        console.error('Read stored Lens session:', error)
        localStorage.removeItem(LENS_AUTH_SESSION_KEY)
        localStorage.removeItem(LENS_ACCOUNT_KEY)
        return undefined
    }
}

export const saveLensAuthSession = (session: LensAuthSession) => {
    localStorage.setItem(LENS_AUTH_SESSION_KEY, JSON.stringify(session))
    localStorage.setItem(LENS_ACCOUNT_KEY, session.accountAddress)
}

export const clearLensAuthSession = () => {
    localStorage.removeItem(LENS_AUTH_SESSION_KEY)
    localStorage.removeItem(LENS_ACCOUNT_KEY)
}

export const getStoredLensAccount = () => getStoredLensAuthSession()?.accountAddress || ''

export const getStoredLensAccountProfile = (): StoredLensAccountProfile | undefined => {
    const session = getStoredLensAuthSession()
    if (!session) return undefined

    return {
        address: session.accountAddress,
        ...(session.accountHandle ? { handle: session.accountHandle } : {}),
        ...(session.accountName ? { name: session.accountName } : {}),
        ...(session.accountAvatarUrl ? { avatarUrl: session.accountAvatarUrl } : {})
    }
}
