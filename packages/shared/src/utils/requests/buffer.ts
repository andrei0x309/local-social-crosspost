import { Capacitor, CapacitorHttp } from '@capacitor/core'

const BUFFER_CONNECTION_KEY = 'localcrosspost.buffer-connection'
const BUFFER_DIRECT_API_URL = 'https://api.buffer.com'
const BUFFER_API_URL = import.meta.env.VITE_BUFFER_API_PROXY_URL || (
    import.meta.env.DEV ? '/api/buffer' : 'https://crosspost.pages.dev/api/buffer'
)

export interface BufferChannel {
    id: string
    name: string
    displayName?: string | null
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

const readBufferConnection = (): BufferConnection | undefined => {
    const stored = localStorage.getItem(BUFFER_CONNECTION_KEY)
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
        console.error('Read stored Buffer connection:', error)
        localStorage.removeItem(BUFFER_CONNECTION_KEY)
        return undefined
    }
}

const saveBufferConnection = (connection: BufferConnection) => {
    localStorage.setItem(BUFFER_CONNECTION_KEY, JSON.stringify(connection))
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

const fetchTwitterChannels = async (apiKey: string): Promise<BufferChannel[]> => {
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
        id name displayName avatar service isDisconnected isLocked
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
                channel.service === 'twitter'
                && !channel.isDisconnected
                && !channel.isLocked
            )
            .map(({ id, name, displayName, avatar }) => ({
                id,
                name,
                displayName,
                avatar,
                organizationId
            }))
    )
        .sort((a, b) => (a.displayName || a.name).localeCompare(b.displayName || b.name))

    if (!channels.length) {
        throw new Error('No active X/Twitter channels were found. Connect an X account in Buffer and try again.')
    }
    return channels
}

export const getStoredBufferConnection = () => readBufferConnection()

export const isBufferConnected = () => {
    const connection = readBufferConnection()
    return !!connection?.channels.some((channel) => channel.id === connection.selectedChannelId)
}

export const connectBuffer = async (apiKey: string): Promise<BufferConnection> => {
    const token = apiKey.trim()
    if (!token) throw new Error('Enter a Buffer API key.')

    const current = readBufferConnection()
    if (
        current?.apiKey === token
        && current.channels.some((channel) => channel.id === current.selectedChannelId)
    ) {
        return current
    }

    const channels = await fetchTwitterChannels(token)
    const selectedChannelId = channels.some((channel) => channel.id === current?.selectedChannelId)
        ? current!.selectedChannelId
        : channels[0]!.id
    const connection = {
        apiKey: token,
        channels,
        selectedChannelId,
        channelsCachedAt: Date.now()
    }
    saveBufferConnection(connection)
    return connection
}

export const refreshBufferChannels = async (): Promise<BufferConnection> => {
    const current = readBufferConnection()
    if (!current) throw new Error('Connect a Buffer API key before refreshing X channels.')

    const channels = await fetchTwitterChannels(current.apiKey)
    const connection = {
        ...current,
        channels,
        selectedChannelId: channels.some((channel) => channel.id === current.selectedChannelId)
            ? current.selectedChannelId
            : channels[0]!.id,
        channelsCachedAt: Date.now()
    }
    saveBufferConnection(connection)
    return connection
}

export const selectBufferChannel = (channelId: string): BufferConnection => {
    const current = readBufferConnection()
    if (!current) throw new Error('Connect Buffer before selecting an X channel.')
    if (!current.channels.some((channel) => channel.id === channelId)) {
        throw new Error('The selected X channel is no longer available. Refresh the channel list.')
    }

    const connection = { ...current, selectedChannelId: channelId }
    saveBufferConnection(connection)
    return connection
}

export const disconnectBuffer = () => {
    localStorage.removeItem(BUFFER_CONNECTION_KEY)
}

const createBufferPost = async (text: string, thread?: string[]) => {
    const connection = readBufferConnection()
    if (!connection) throw new Error('Connect Buffer before posting to X.')
    if (!connection.channels.some((channel) => channel.id === connection.selectedChannelId)) {
        throw new Error('No X channel is selected. Reconnect Buffer or refresh its channels.')
    }

    const query = `mutation CreateBufferPost($input: CreatePostInput!) {
      createPost(input: $input) {
        __typename
        ... on PostActionSuccess { post { id } }
        ... on MutationError { message }
      }
    }`
    const input = {
        channelId: connection.selectedChannelId,
        text,
        assets: [],
        needsApproval: false,
        schedulingType: 'automatic',
        mode: 'shareNow',
        ...(thread ? {
            metadata: {
                twitter: {
                    thread: thread.map((item) => ({ text: item, assets: [] }))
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
        throw new Error(result?.message || 'Buffer did not confirm the X post.')
    }
    return result.post.id
}

const rejectLocalMedia = (media: Array<{ x?: unknown }>) => {
    if (media.some((item) => item.x !== undefined && item.x !== null)) {
        throw new Error('Buffer X posting does not accept local image uploads yet. Remove the image from X or post text only.')
    }
}

export const submitBufferPost = async ({
    content,
    media = []
}: {
    content: string
    media?: Array<{ x?: unknown }>
}) => {
    rejectLocalMedia(media)
    return { id: await createBufferPost(content) }
}

export const submitBufferThread = async ({
    posts
}: {
    posts: Array<{ content: string; media?: Array<{ x?: unknown }> }>
}) => {
    if (!posts.length) throw new Error('Add at least one post to the X thread.')
    posts.forEach(({ media = [] }) => rejectLocalMedia(media))
    const [first, ...replies] = posts
    return { id: await createBufferPost(first!.content, [first!.content, ...replies.map(({ content }) => content)]) }
}
