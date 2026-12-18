import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { readSecret, removeSecret, writeSecret } from './secret-storage'

export const BUFFER_CONNECTION_KEY = 'localcrosspost.buffer-connection'
export const BUFFER_THREADS_CONNECTION_KEY = 'localcrosspost.buffer-threads'
type BufferService = 'twitter' | 'threads'
const connectionKey = (service: BufferService) => service === 'twitter' ? BUFFER_CONNECTION_KEY : BUFFER_THREADS_CONNECTION_KEY
const BUFFER_DIRECT_API_URL = 'https://api.buffer.com'
const BUFFER_API_URL = import.meta.env.VITE_BUFFER_API_PROXY_URL || (
    import.meta.env.DEV ? '/api/buffer' : 'https://crosspost.pages.dev/api/buffer'
)

export interface BufferChannel {
    id: string
    name: string
    displayName?: string | null
    externalLink?: string | null
    avatar?: string | null
    organizationId: string
}

export interface BufferConnection {
    apiKey: string
    channels: BufferChannel[]
    selectedChannelId: string
    channelsCachedAt: number
}

interface BufferApiResponse<T> {
    data?: T
    errors?: Array<{ message?: string }>
}

const readBufferConnection = async (service: BufferService = 'twitter'): Promise<BufferConnection | undefined> => {
    const stored = await readSecret(connectionKey(service))
    if (!stored) return undefined

    try {
        const connection = JSON.parse(stored) as Partial<BufferConnection>
        if (
            typeof connection.apiKey !== 'string'
            || !Array.isArray(connection.channels)
            || typeof connection.selectedChannelId !== 'string'
            || typeof connection.channelsCachedAt !== 'number'
        ) {
            throw new Error('The saved Buffer connection is incomplete.')
        }
        return connection as BufferConnection
    } catch (error) {
        throw new Error('The saved Buffer connection is unreadable.', { cause: error })
    }
}

const saveBufferConnection = (connection: BufferConnection, service: BufferService = 'twitter') => {
    return writeSecret(connectionKey(service), JSON.stringify(connection))
}

const requestBuffer = async <T>(
    apiKey: string,
    query: string,
    variables?: Record<string, unknown>
): Promise<T> => {
    const headers = {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
    }
    let status: number
    let statusText = ''
    let result: BufferApiResponse<T>

    if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
        const response = await CapacitorHttp.post({
            url: BUFFER_DIRECT_API_URL,
            headers,
            data: { query, variables }
        })
        status = response.status
        if (typeof response.data === 'string') {
            try {
                result = JSON.parse(response.data) as BufferApiResponse<T>
            } catch {
                throw new Error(`Buffer returned an unreadable response (${status}).`)
            }
        } else if (response.data && typeof response.data === 'object') {
            result = response.data as BufferApiResponse<T>
        } else {
            throw new Error(`Buffer returned an unreadable response (${status}).`)
        }
    } else {
        const response = await fetch(BUFFER_API_URL, {
            method: 'POST',
            headers,
            body: JSON.stringify({ query, variables })
        })
        status = response.status
        statusText = response.statusText
        try {
            result = await response.json() as BufferApiResponse<T>
        } catch {
            throw new Error(`Buffer returned an unreadable response (${status} ${statusText}).`)
        }
    }

    const errors = result.errors?.map((error) => error.message).filter(Boolean)
    if (status < 200 || status >= 300 || errors?.length || !result.data) {
        throw new Error(
            errors?.join('; ')
            || `Buffer API request failed (${status} ${statusText}).`.trim()
        )
    }
    return result.data
}

const fetchChannels = async (apiKey: string, service: BufferService): Promise<BufferChannel[]> => {
    const organizations = await requestBuffer<{
        account?: { organizations?: Array<{ id: string }> }
    }>(apiKey, `query BufferOrganizations {
      account { organizations { id } }
    }`)
    const organizationIds = organizations.account?.organizations?.map(({ id }) => id) ?? []
    if (!organizationIds.length) throw new Error('No Buffer organizations were found for this API key.')

    const variables: Record<string, unknown> = {}
    const organizationVariables = organizationIds.map((id, index) => {
        const variable = `organization${index}`
        variables[variable] = id
        return variable
    })
    const query = `query BufferChannels(${organizationVariables
        .map((variable) => `$${variable}: OrganizationId!`)
        .join(', ')}) {
      ${organizationVariables.map((variable, index) => `organization${index}: channels(
        input: { organizationId: $${variable} }
      ) {
        id name displayName avatar externalLink service isDisconnected isLocked
      }`).join('\n')}
    }`
    const channelsByOrganization = await requestBuffer<Record<string, Array<Omit<BufferChannel, 'organizationId'> & {
        service: string
        isDisconnected: boolean
        isLocked: boolean
    }> | undefined>>(apiKey, query, variables)
    const channels = organizationIds.flatMap((organizationId, index) =>
        (channelsByOrganization[`organization${index}`] ?? [])
            .filter((channel) =>
                channel.service === service
                && !channel.isDisconnected
                && !channel.isLocked
            )
            .map(({ id, name, displayName, avatar, externalLink }) => ({
                id,
                name,
                displayName,
                avatar,
                externalLink,
                organizationId
            }))
    )
        .sort((a, b) => (a.displayName || a.name).localeCompare(b.displayName || b.name))

    if (!channels.length) {
        throw new Error(`No active ${service === 'twitter' ? 'X/Twitter' : 'Threads'} channels were found. Connect the account in Buffer and try again.`)
    }
    return channels
}

export const getStoredBufferConnection = (service: BufferService = 'twitter') => readBufferConnection(service)

export const isBufferConnected = async (service: BufferService = 'twitter') => {
    const connection = await readBufferConnection(service)
    return !!connection?.channels.some((channel) => channel.id === connection.selectedChannelId)
}

export const connectBuffer = async (apiKey: string, service: BufferService = 'twitter'): Promise<BufferConnection> => {
    const token = apiKey.trim()
    if (!token) throw new Error('Enter a Buffer API key.')

    const current = await readBufferConnection(service)
    if (
        current?.apiKey === token
        && current.channels.some((channel) => channel.id === current.selectedChannelId)
    ) {
        return current
    }

    const channels = await fetchChannels(token, service)
    const selectedChannelId = channels.some((channel) => channel.id === current?.selectedChannelId)
        ? current!.selectedChannelId
        : channels[0]!.id
    const connection = {
        apiKey: token,
        channels,
        selectedChannelId,
        channelsCachedAt: Date.now()
    }
    await saveBufferConnection(connection, service)
    return connection
}

export const refreshBufferChannels = async (service: BufferService = 'twitter'): Promise<BufferConnection> => {
    const current = await readBufferConnection(service)
    if (!current) throw new Error('Connect a Buffer API key before refreshing X channels.')

    const channels = await fetchChannels(current.apiKey, service)
    const connection = {
        ...current,
        channels,
        selectedChannelId: channels.some((channel) => channel.id === current.selectedChannelId)
            ? current.selectedChannelId
            : channels[0]!.id,
        channelsCachedAt: Date.now()
    }
    await saveBufferConnection(connection, service)
    return connection
}

export const selectBufferChannel = async (channelId: string, service: BufferService = 'twitter'): Promise<BufferConnection> => {
    const current = await readBufferConnection(service)
    if (!current) throw new Error('Connect Buffer before selecting an X channel.')
    if (!current.channels.some((channel) => channel.id === channelId)) {
        throw new Error('The selected X channel is no longer available. Refresh the channel list.')
    }

    const connection = { ...current, selectedChannelId: channelId }
    await saveBufferConnection(connection, service)
    return connection
}

export const disconnectBuffer = (service: BufferService = 'twitter') => {
    return removeSecret(connectionKey(service))
}

type BufferAsset = { image?: { id: string }; video?: { id: string }; document?: { id: string; title: string } }

const uploadBufferMedia = async (connection: BufferConnection, file: Blob): Promise<BufferAsset> => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
        throw new Error('Buffer media uploads are available on Android only.')
    }
    if (!(file instanceof File)) throw new Error('Buffer requires a named media file.')
    const extension = file.name.split('.').pop()?.toLowerCase()
    const images = ['jpg', 'jpeg', 'jfif', 'png', 'webp', 'heic', 'heif', 'hif', 'avif', 'gif']
    const videos = ['mp4', 'mov', 'm4v', 'avi', 'webm']
    if (!extension || ![...images, ...videos, 'pdf'].includes(extension)) {
        throw new Error('Buffer does not support this file type.')
    }
    const max = extension === 'gif' ? 15 : images.includes(extension) ? 10 : 100
    if (!file.size || file.size > max * 1024 * 1024) throw new Error(`${file.name} must be non-empty and no larger than ${max} MB.`)
    const organizationId = connection.channels.find(({ id }) => id === connection.selectedChannelId)?.organizationId
    if (!organizationId) throw new Error('No X channel is selected. Refresh Buffer channels.')
    const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onerror = () => reject(new Error('Could not read the media file.'))
        reader.onload = () => {
            if (typeof reader.result !== 'string') return reject(new Error('Could not read the media file.'))
            resolve(reader.result.slice(reader.result.indexOf(',') + 1))
        }
        reader.readAsDataURL(file)
    })
    const encode = (value: string) => btoa(Array.from(new TextEncoder().encode(value), (byte) => String.fromCharCode(byte)).join(''))
    const response = await CapacitorHttp.post({
        url: 'https://uploads.buffer.com/uploads',
        headers: {
            Authorization: `Bearer ${connection.apiKey}`,
            'Tus-Resumable': '1.0.0',
            'Content-Type': 'application/offset+octet-stream',
            'Upload-Length': String(file.size),
            'Upload-Metadata': `filename ${encode(file.name)},organizationId ${encode(organizationId)}`
        },
        data,
        dataType: 'file',
        readTimeout: 120000
    })
    let asset: { id?: string; type?: string; status?: string }
    try {
        asset = typeof response.data === 'string' ? JSON.parse(response.data) : response.data
    } catch {
        throw new Error(`Buffer media upload failed (${response.status}).`)
    }
    if (response.status < 200 || response.status >= 300 || !asset?.id || asset.status !== 'ready') {
        throw new Error(`Buffer media upload failed (${response.status}): ${asset?.status || 'asset not ready'}.`)
    }
    if (asset.type === 'image') return { image: { id: asset.id } }
    if (asset.type === 'video') return { video: { id: asset.id } }
    if (asset.type === 'document') return { document: { id: asset.id, title: file.name } }
    throw new Error('Buffer returned an unsupported media type.')
}

const createBufferPost = async (posts: Array<{ content: string; media?: Array<{ x?: unknown }> }>, service: BufferService = 'twitter') => {
    const connection = await readBufferConnection(service)
    if (!connection) throw new Error('Connect Buffer before posting.')
    if (!connection.channels.some((channel) => channel.id === connection.selectedChannelId)) {
        throw new Error('No Buffer channel is selected. Reconnect Buffer or refresh its channels.')
    }

    const uploaded = []
    for (const post of posts) {
        const assets: BufferAsset[] = []
        for (const item of post.media ?? []) {
            if (item.x === undefined || item.x === null) continue
            if (!(item.x instanceof Blob)) throw new Error('Buffer requires a local media file.')
            assets.push(await uploadBufferMedia(connection, item.x))
        }
        uploaded.push({ text: post.content, assets })
    }
    const first = uploaded[0]!
    const query = `mutation CreateBufferPost($input: CreatePostInput!) {
      createPost(input: $input) {
        __typename
        ... on PostActionSuccess { post { id } }
        ... on MutationError { message }
      }
    }`
    const input = {
        channelId: connection.selectedChannelId,
        text: first.text,
        assets: first.assets,
        needsApproval: false,
        schedulingType: 'automatic',
        mode: 'shareNow',
        ...(uploaded.length > 1 ? {
            metadata: {
                twitter: {
                    thread: uploaded
                }
            }
        } : {})
    }
    const data = await requestBuffer<{
        createPost?: {
            __typename: string
            post?: { id?: string }
            message?: string
        }
    }>(connection.apiKey, query, { input })
    const result = data.createPost
    if (result?.__typename !== 'PostActionSuccess' || !result.post?.id) {
        throw new Error(result?.message || 'Buffer did not confirm the post.')
    }
    return result.post.id
}

export const submitBufferPost = async ({
    content,
    media = [],
    service = 'twitter'
}: {
    content: string
    media?: Array<{ x?: unknown }>
    service?: BufferService
}) => {
    return { id: await createBufferPost([{ content, media }], service) }
}

export const submitBufferThread = async ({
    posts
}: {
    posts: Array<{ content: string; media?: Array<{ x?: unknown }> }>
}) => {
    if (!posts.length) throw new Error('Add at least one post to the X thread.')
    return { id: await createBufferPost(posts) }
}
