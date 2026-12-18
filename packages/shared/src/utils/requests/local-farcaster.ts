import { connectFarcasterToken, exchangeFarcasterSignature, publishFarcaster, type FarcasterAuthRequest, type FarcasterConnection } from './farcaster-api'
import { readSecret, removeSecret, writeSecret } from './secret-storage'

const KEY = 'localcrosspost.farcaster'

export const getLocalFarcasterConnection = async (): Promise<FarcasterConnection | undefined> => {
    const stored = await readSecret(KEY)
    if (!stored) return undefined
    const value = JSON.parse(stored) as Partial<FarcasterConnection>
    if (!value.token || !value.username || !Number.isSafeInteger(value.fid)) throw new Error('The saved Farcaster connection is incomplete.')
    return value as FarcasterConnection
}

export const connectLocalFarcaster = async (token: string) => {
    const connection = await connectFarcasterToken(token)
    await writeSecret(KEY, JSON.stringify(connection))
    return connection
}

export const connectLocalFarcasterWallet = async (request: FarcasterAuthRequest, signature: string) => {
    const connection = await exchangeFarcasterSignature(request, signature)
    await writeSecret(KEY, JSON.stringify(connection))
    return connection
}

export const disconnectLocalFarcaster = () => removeSecret(KEY)

export const postLocalFarcaster = async (text: string, media: Array<{ farcaster?: unknown }>) => {
    const connection = await getLocalFarcasterConnection()
    if (!connection) throw new Error('Connect Farcaster before posting.')
    const files = media.map((item) => {
        if (!(item.farcaster instanceof File)) throw new Error('Farcaster requires local media files.')
        return item.farcaster
    })
    return publishFarcaster(connection, text, files)
}
