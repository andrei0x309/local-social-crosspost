import { createError } from 'h3'
import { basename } from 'node:path'
import { Buffer } from 'node:buffer'
import type { ConnectionRow } from '../repository'
import { openSecret, sealSecret } from '../crypto'
import { getConnection, saveConnection } from '../repository'
import type { UploadedMedia } from '../media'

const BUFFER_API_URL = 'https://api.buffer.com'

export interface BufferChannel {
  id: string
  name: string
  displayName?: string | null
  externalLink?: string | null
  avatar?: string | null
  organizationId: string
}

interface BufferSecrets {
  apiKey: string
  selectedChannelId: string
  channels: BufferChannel[]
  channelsCachedAt: number
}

interface BufferResponse<T> {
  data?: T
  errors?: Array<{ message?: string }>
}

const requestBuffer = async <T>(
  apiKey: string,
  query: string,
  variables?: Record<string, unknown>,
) => {
  const response = await fetch(BUFFER_API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, variables }),
  })
  let result: BufferResponse<T>
  try {
    result = (await response.json()) as BufferResponse<T>
  } catch {
    throw createError({
      statusCode: 502,
      statusMessage: `Buffer returned an unreadable response (${response.status}).`,
    })
  }
  const errors = result.errors?.map(({ message }) => message).filter(Boolean)
  if (!response.ok || errors?.length || !result.data) {
    throw createError({
      statusCode: 502,
      statusMessage: `Buffer: ${errors?.join('; ') || `API request failed (${response.status} ${response.statusText}).`}`,
    })
  }
  return result.data
}

type BufferTarget = 'buffer' | 'threads'
const fetchChannels = async (
  apiKey: string,
  target: BufferTarget,
): Promise<BufferChannel[]> => {
  const organizations = await requestBuffer<{
    account?: { organizations?: Array<{ id: string }> }
  }>(apiKey, 'query BufferOrganizations { account { organizations { id } } }')
  const ids = organizations.account?.organizations?.map(({ id }) => id) ?? []
  if (!ids.length)
    throw createError({
      statusCode: 400,
      statusMessage: 'No Buffer organizations were found for this API key.',
    })

  const variables: Record<string, unknown> = {}
  const aliases = ids.map((id, index) => {
    variables[`organization${index}`] = id
    return `organization${index}`
  })
  const query = `query BufferChannels(${aliases.map((name) => `$${name}: OrganizationId!`).join(', ')}) {
    ${aliases
      .map(
        (name) => `${name}: channels(input: { organizationId: $${name} }) {
      id name displayName avatar externalLink service isDisconnected isLocked
    }`,
      )
      .join('\n')}
  }`
  const organizationsData = await requestBuffer<
    Record<
      string,
      Array<{
        id: string
        name: string
        displayName?: string | null
        externalLink?: string | null
        avatar?: string | null
        service: string
        isDisconnected: boolean
        isLocked: boolean
      }>
    >
  >(apiKey, query, variables)
  const channels = ids
    .flatMap((organizationId, index) =>
      (organizationsData[`organization${index}`] ?? [])
        .filter(
          (channel) =>
            channel.service === (target === 'buffer' ? 'twitter' : 'threads') &&
            !channel.isDisconnected &&
            !channel.isLocked,
        )
        .map(({ id, name, displayName, avatar, externalLink }) => ({
          id,
          name,
          displayName,
          avatar,
          externalLink,
          organizationId,
        })),
    )
    .sort((a, b) =>
      (a.displayName || a.name).localeCompare(b.displayName || b.name),
    )

  if (!channels.length) {
    throw createError({
      statusCode: 400,
      statusMessage: `No active ${target === 'buffer' ? 'X' : 'Threads'} channels found. Connect the account in Buffer first.`,
    })
  }
  return channels
}

export const connectBuffer = async (
  userId: string,
  apiKey: string,
  target: BufferTarget = 'buffer',
) => {
  const token = apiKey.trim()
  if (!token)
    throw createError({
      statusCode: 400,
      statusMessage: 'Enter a Buffer API key.',
    })

  const current = await getConnection(userId, target)
  if (target === 'threads' && current)
    throw createError({
      statusCode: 409,
      statusMessage: 'Disconnect Threads first.',
    })
  const previous = current
    ? openSecret<BufferSecrets>(current.encryptedSecret)
    : undefined
  const channels =
    previous?.apiKey === token
      ? previous.channels
      : await fetchChannels(token, target)
  const selectedChannel =
    channels.find(({ id }) => id === previous?.selectedChannelId) ?? channels[0]
  if (!selectedChannel)
    throw createError({
      statusCode: 400,
      statusMessage:
        'No Buffer channels are available. Refresh the channel list.',
    })
  const selectedChannelId = selectedChannel.id
  const secrets: BufferSecrets = {
    apiKey: token,
    selectedChannelId,
    channels,
    channelsCachedAt:
      previous?.apiKey === token ? previous.channelsCachedAt : Date.now(),
  }
  await saveConnection({
    userId,
    platform: target,
    encryptedSecret: sealSecret(secrets),
    metadata: {
      channels,
      selectedChannelId,
      channelsCachedAt: secrets.channelsCachedAt,
      ...(target === 'threads' ? { mode: 'buffer' } : {}),
    },
  })
  return {
    channels,
    selectedChannelId,
    channelsCachedAt: secrets.channelsCachedAt,
  }
}

export const selectBufferChannel = async (
  userId: string,
  channelId: string,
  target: BufferTarget = 'buffer',
) => {
  const connection = await getConnection(userId, target)
  if (!connection)
    throw createError({
      statusCode: 404,
      statusMessage: 'Connect Buffer first.',
    })
  if (target === 'threads' && JSON.parse(connection.metadata).mode !== 'buffer')
    throw createError({
      statusCode: 400,
      statusMessage: 'Threads is not connected through Buffer.',
    })
  const secrets = openSecret<BufferSecrets>(connection.encryptedSecret)
  if (!secrets.channels.some(({ id }) => id === channelId)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'That X channel is not in the cached channel list.',
    })
  }
  secrets.selectedChannelId = channelId
  await saveConnection({
    userId,
    platform: target,
    encryptedSecret: sealSecret(secrets),
    metadata: {
      channels: secrets.channels,
      selectedChannelId: channelId,
      channelsCachedAt: secrets.channelsCachedAt,
      ...(target === 'threads' ? { mode: 'buffer' } : {}),
    },
  })
  return {
    channels: secrets.channels,
    selectedChannelId: channelId,
    channelsCachedAt: secrets.channelsCachedAt,
  }
}

export const refreshBufferChannels = async (
  userId: string,
  target: BufferTarget = 'buffer',
) => {
  const connection = await getConnection(userId, target)
  if (!connection)
    throw createError({
      statusCode: 404,
      statusMessage: 'Connect Buffer first.',
    })
  if (target === 'threads' && JSON.parse(connection.metadata).mode !== 'buffer')
    throw createError({
      statusCode: 400,
      statusMessage: 'Threads is not connected through Buffer.',
    })
  const secrets = openSecret<BufferSecrets>(connection.encryptedSecret)
  const channels = await fetchChannels(secrets.apiKey, target)
  const selectedChannel =
    channels.find(({ id }) => id === secrets.selectedChannelId) ?? channels[0]
  if (!selectedChannel)
    throw createError({
      statusCode: 400,
      statusMessage:
        'No Buffer channels are available. Refresh the channel list.',
    })
  const selectedChannelId = selectedChannel.id
  const next = {
    ...secrets,
    channels,
    selectedChannelId,
    channelsCachedAt: Date.now(),
  }
  await saveConnection({
    userId,
    platform: target,
    encryptedSecret: sealSecret(next),
    metadata: {
      channels,
      selectedChannelId,
      channelsCachedAt: next.channelsCachedAt,
      ...(target === 'threads' ? { mode: 'buffer' } : {}),
    },
  })
  return {
    channels,
    selectedChannelId,
    channelsCachedAt: next.channelsCachedAt,
  }
}

const uploadBufferMedia = async (
  secrets: BufferSecrets,
  file: UploadedMedia,
) => {
  const filename = basename(file.filename)
  const extension = filename.split('.').pop()?.toLowerCase()
  const gif = extension === 'gif'
  const videoExtensions = ['mp4', 'mov', 'm4v', 'avi', 'webm']
  const document = extension === 'pdf'
  const imageExtensions = [
    'jpg',
    'jpeg',
    'jfif',
    'png',
    'webp',
    'heic',
    'heif',
    'hif',
    'avif',
    'gif',
  ]
  if (
    !extension ||
    (!imageExtensions.includes(extension) &&
      !videoExtensions.includes(extension) &&
      !document)
  ) {
    throw createError({
      statusCode: 400,
      statusMessage: `Buffer does not support the file type "${extension || 'unknown'}".`,
    })
  }
  const maxBytes = gif
    ? 15 * 1024 * 1024
    : imageExtensions.includes(extension)
      ? 10 * 1024 * 1024
      : videoExtensions.includes(extension)
        ? 100 * 1024 * 1024
        : 100 * 1024 * 1024
  if (file.data.length > maxBytes) {
    throw createError({
      statusCode: 400,
      statusMessage: `${filename} exceeds Buffer's ${Math.round(maxBytes / (1024 * 1024))} MB upload limit.`,
    })
  }

  const bytes = new Uint8Array(file.data.length)
  bytes.set(file.data)
  const channel = secrets.channels.find(
    ({ id }) => id === secrets.selectedChannelId,
  )
  if (!channel)
    throw createError({
      statusCode: 400,
      statusMessage: 'No Buffer channel is selected. Refresh the channel list.',
    })
  const response = await fetch('https://uploads.buffer.com/uploads', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secrets.apiKey}`,
      'Tus-Resumable': '1.0.0',
      'Content-Type': 'application/offset+octet-stream',
      'Upload-Length': String(file.data.length),
      'Upload-Metadata': [
        `filename ${Buffer.from(filename).toString('base64')}`,
        `organizationId ${Buffer.from(channel.organizationId).toString('base64')}`,
      ].join(','),
    },
    body: bytes,
  })
  let asset: { id?: string; type?: string; status?: string }
  try {
    asset = (await response.json()) as typeof asset
  } catch {
    throw createError({
      statusCode: 502,
      statusMessage: `Buffer media upload failed (${response.status} ${response.statusText}).`,
    })
  }
  if (!response.ok || !asset.id || asset.status !== 'ready') {
    throw createError({
      statusCode: 502,
      statusMessage: `Buffer media upload failed: ${!response.ok ? `${response.status} ${response.statusText}` : asset.status || 'asset not ready'}.`,
    })
  }
  const type =
    asset.type ||
    (document
      ? 'document'
      : videoExtensions.includes(extension)
        ? 'video'
        : 'image')
  if (!['image', 'video', 'document'].includes(type)) {
    throw createError({
      statusCode: 502,
      statusMessage: 'Buffer returned an unsupported media asset type.',
    })
  }
  return { id: asset.id, type }
}

const createBufferPost = async (
  secrets: BufferSecrets,
  content: string,
  media: UploadedMedia[],
) => {
  const assets = []
  for (const file of media) {
    const asset = await uploadBufferMedia(secrets, file)
    assets.push(
      asset.type === 'document'
        ? { document: { id: asset.id, title: file.filename } }
        : { [asset.type]: { id: asset.id } },
    )
  }
  const data = await requestBuffer<{
    createPost?: {
      __typename: string
      post?: { id?: string }
      message?: string
    }
  }>(
    secrets.apiKey,
    `mutation CreateBufferPost($input: CreatePostInput!) {
    createPost(input: $input) {
      __typename
      ... on PostActionSuccess { post { id } }
      ... on MutationError { message }
    }
  }`,
    {
      input: {
        channelId: secrets.selectedChannelId,
        text: content,
        assets,
        needsApproval: false,
        schedulingType: 'automatic',
        mode: 'shareNow',
      },
    },
  )
  const result = data.createPost
  if (result?.__typename !== 'PostActionSuccess' || !result.post?.id) {
    throw createError({
      statusCode: 502,
      statusMessage: `Buffer: ${result?.message || 'Post was not confirmed.'}`,
    })
  }
  return { id: result.post.id }
}

export const postBufferWithMedia = async (
  connection: ConnectionRow,
  content: string,
  media: UploadedMedia[],
) => {
  const secrets = openSecret<BufferSecrets>(connection.encryptedSecret)
  if (!secrets.channels.some(({ id }) => id === secrets.selectedChannelId)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'No Buffer channel is selected. Refresh Buffer channels.',
    })
  }
  return createBufferPost(secrets, content, media)
}
