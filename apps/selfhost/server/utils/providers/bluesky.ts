import { createError } from 'h3'
import { openSecret, sealSecret } from '../crypto'
import type { UploadedMedia } from '../media'
import type { ConnectionRow } from '../repository'
import { saveConnection } from '../repository'

const SERVICE_URL = 'https://bsky.social'

class BlueskyApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message)
  }
}

interface BlueskySession {
  did: string
  handle: string
  accessJwt: string
  refreshJwt: string
  identifier: string
  appPassword: string
}

interface PostReference {
  uri: string
  cid: string
}

const providerRequest = async (path: string, init: RequestInit = {}) => {
  const response = await fetch(`${SERVICE_URL}/xrpc/${path}`, init)
  if (!response.ok) {
    let message = `${response.status} ${response.statusText}`.trim()
    let code: string | undefined
    try {
      const body = (await response.json()) as {
        message?: string
        error?: string
      }
      code = body.error
      message = body.message || body.error || message
    } catch {
      // Some AT Protocol errors are not returned as JSON.
    }
    throw new BlueskyApiError(message, response.status, code)
  }
  return response
}

const createSession = async (
  identifier: string,
  appPassword: string,
): Promise<BlueskySession> => {
  let session: Partial<BlueskySession>
  try {
    const response = await providerRequest('com.atproto.server.createSession', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password: appPassword }),
    })
    session = (await response.json()) as Partial<BlueskySession>
  } catch (error) {
    if (error instanceof BlueskyApiError) {
      throw createError({
        statusCode: error.status === 401 || error.status === 400 ? 400 : 502,
        statusMessage: `Bluesky: ${error.message}`,
      })
    }
    throw error
  }
  if (
    !session.did ||
    !session.handle ||
    !session.accessJwt ||
    !session.refreshJwt
  ) {
    throw createError({
      statusCode: 502,
      statusMessage: 'Bluesky returned an incomplete session.',
    })
  }
  return {
    ...session,
    did: session.did,
    handle: session.handle,
    accessJwt: session.accessJwt,
    refreshJwt: session.refreshJwt,
    identifier,
    appPassword,
  }
}

export const connectBluesky = async (
  userId: string,
  identifier: string,
  appPassword: string,
) => {
  const session = await createSession(identifier, appPassword)
  await saveConnection({
    userId,
    platform: 'bsky',
    encryptedSecret: sealSecret(session),
    metadata: { handle: session.handle, did: session.did },
  })
  return { handle: session.handle, did: session.did }
}

const refreshSession = async (session: BlueskySession) => {
  try {
    const response = await providerRequest(
      'com.atproto.server.refreshSession',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.refreshJwt}` },
      },
    )
    const refreshed = (await response.json()) as Partial<BlueskySession>
    if (!refreshed.accessJwt || !refreshed.refreshJwt) {
      throw createError({
        statusCode: 502,
        statusMessage: 'Bluesky returned an incomplete refreshed session.',
      })
    }
    return { ...session, ...refreshed }
  } catch (error) {
    if (
      !(error instanceof BlueskyApiError) ||
      ![400, 401].includes(error.status)
    ) {
      throw error
    }
    return createSession(
      session.identifier || session.handle,
      session.appPassword,
    )
  }
}

export const postBluesky = async (
  connection: ConnectionRow,
  content: string,
  media: UploadedMedia[] = [],
): Promise<PostReference> => {
  let session = openSecret<BlueskySession>(connection.encryptedSecret)
  if (media.length > 4) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bluesky posts support up to four images.',
    })
  }
  if (media.some(({ mimeType }) => !mimeType.startsWith('image/'))) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bluesky only supports image attachments here.',
    })
  }
  if (media.some(({ data }) => data.length > 1_000_000)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bluesky images must be 1 MB or smaller.',
    })
  }

  const authenticatedRequest = async (path: string, init: RequestInit) => {

    const send = () =>
      providerRequest(path, {
        ...init,
        headers: {
          ...Object.fromEntries(new Headers(init.headers)),
          Authorization: `Bearer ${session.accessJwt}`,
        },
      })

    const isExpired = (error: unknown): error is BlueskyApiError =>
      error instanceof BlueskyApiError &&
      (error.status === 401 || error.code === 'ExpiredToken')

    try {
      return await send()
    } catch (error) {
      if (!isExpired(error)) {
        if (error instanceof BlueskyApiError) {
          throw createError({
            statusCode: 502,
            statusMessage: `Bluesky: ${error.message}`,
          })
        }
        throw error
      }
      session = await refreshSession(session)
      await saveConnection({
        userId: connection.userId,
        platform: 'bsky',
        encryptedSecret: sealSecret(session),
        metadata: JSON.parse(connection.metadata),
      })
      try {
        return await send()
      } catch (retryError) {
        if (retryError instanceof BlueskyApiError) {
          throw createError({
            statusCode: 502,
            statusMessage: `Bluesky: ${retryError.message}`,
          })
        }
        throw retryError
      }
    }
  }

  const uploadedImages: Array<{ alt: string; image: Record<string, unknown> }> =
    []
  for (const file of media) {
    const bytes = new Uint8Array(file.data.length)
    bytes.set(file.data)
    const response = await authenticatedRequest('com.atproto.repo.uploadBlob', {
      method: 'POST',
      headers: { 'Content-Type': file.mimeType },
      body: bytes,
    })
    const result = (await response.json()) as { blob?: Record<string, unknown> }
    if (!result.blob)
      throw createError({
        statusCode: 502,
        statusMessage: 'Bluesky did not return an uploaded image.',
      })
    uploadedImages.push({ alt: '', image: result.blob })
  }

  const record: Record<string, unknown> = {
    $type: 'app.bsky.feed.post',
    text: content,
    createdAt: new Date().toISOString(),
  }
  if (uploadedImages.length) {
    record.embed = {
      $type: 'app.bsky.embed.images',
      images: uploadedImages,
    }
  }
  const response = await authenticatedRequest('com.atproto.repo.createRecord', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      repo: session.did,
      collection: 'app.bsky.feed.post',
      record,
    }),
  })
  const result = (await response.json()) as Partial<PostReference>
  if (!result.uri || !result.cid) {
    throw createError({
      statusCode: 502,
      statusMessage: 'Bluesky did not return the created post.',
    })
  }
  return { uri: result.uri, cid: result.cid }
}
