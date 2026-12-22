import { createError } from 'h3'
import { Buffer } from 'node:buffer'
import { chains } from '@lens-chain/sdk/viem'
import { immutable, StorageClient } from '@lens-chain/storage-client'
import { image, MediaImageMimeType, textOnly } from '@lens-protocol/metadata'
import type { ConnectionRow } from '../repository'
import type { UploadedMedia } from '../media'
import { openSecret, sealSecret } from '../crypto'
import { saveConnection } from '../repository'

const LENS_API_URL = 'https://api.lens.xyz/graphql'
const storageClient = StorageClient.create()
const imageMimeTypes: MediaImageMimeType[] = [
  MediaImageMimeType.AVIF,
  MediaImageMimeType.BMP,
  MediaImageMimeType.GIF,
  MediaImageMimeType.HEIC,
  MediaImageMimeType.JPEG,
  MediaImageMimeType.PNG,
  MediaImageMimeType.SVG_XML,
  MediaImageMimeType.TIFF,
  MediaImageMimeType.WEBP,
  MediaImageMimeType.X_MS_BMP,
]

interface LensSession {
  accountAddress: string
  walletAddress: string
  accessToken: string
  refreshToken: string
  accountHandle?: string
  accountName?: string
  accountAvatarUrl?: string
}

class LensApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

const requestLensApi = async <T>(
  query: string,
  variables: Record<string, unknown>,
  accessToken?: string,
  signal?: AbortSignal,
) => {
  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (accessToken) headers.set('X-Access-Token', accessToken)
  const response = await fetch(LENS_API_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify({ query, variables }),
    signal,
  })
  let result: { data?: T; errors?: Array<{ message?: string }> }
  try {
    result = (await response.json()) as typeof result
  } catch {
    throw new LensApiError(
      `Lens returned an unreadable response (${response.status}).`,
      response.status,
    )
  }
  if (!response.ok || result.errors?.length || !result.data) {
    const message = result.errors
      ?.map(({ message }) => message)
      .filter(Boolean)
      .join('; ')
    throw new LensApiError(
      message || `Lens API request failed (${response.status}).`,
      response.status,
    )
  }
  return result.data
}

export const refreshLensSession = async (
  session: LensSession,
  signal?: AbortSignal,
) => {
  const data = await requestLensApi<{
    refresh?: {
      __typename: string
      accessToken?: string
      refreshToken?: string
      reason?: string
    }
  }>(
    `mutation Refresh($request: RefreshRequest!) {
    refresh(request: $request) {
      __typename
      ... on AuthenticationTokens { accessToken refreshToken }
      ... on ForbiddenError { reason }
    }
  }`,
    { request: { refreshToken: session.refreshToken } },
    undefined,
    signal,
  )
  const response = data.refresh
  if (
    response?.__typename !== 'AuthenticationTokens' ||
    !response.accessToken ||
    !response.refreshToken
  ) {
    throw new Error(
      response?.reason ||
        'Your Lens session expired. Reconnect your wallet and sign in again.',
    )
  }
  return {
    ...session,
    accessToken: response.accessToken,
    refreshToken: response.refreshToken,
  }
}

const persistSession = (connection: ConnectionRow, session: LensSession) =>
  saveConnection({
    userId: connection.userId,
    platform: 'lens',
    encryptedSecret: sealSecret(session),
    metadata: JSON.parse(connection.metadata),
  })

const accessTokenExpiresSoon = (accessToken: string) => {
  const payload = accessToken.split('.')[1]
  if (!payload) return true
  try {
    const claims = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    ) as { exp?: number }
    return (
      typeof claims.exp !== 'number' || Date.now() >= claims.exp * 1000 - 60000
    )
  } catch {
    return true
  }
}

const requestAuthenticatedLensApi = async <T>(
  connection: ConnectionRow,
  session: LensSession,
  query: string,
  variables: Record<string, unknown>,
) => {
  if (accessTokenExpiresSoon(session.accessToken)) {
    Object.assign(session, await refreshLensSession(session))
    await persistSession(connection, session)
  }
  try {
    return await requestLensApi<T>(query, variables, session.accessToken)
  } catch (error) {
    if (!(error instanceof LensApiError) || error.status !== 401) throw error
    const refreshed = await refreshLensSession(session)
    Object.assign(session, refreshed)
    await persistSession(connection, session)
    return requestLensApi<T>(query, variables, session.accessToken)
  }
}

const uploadLensMetadata = async (content: string, media: UploadedMedia[]) => {
  if (media.length > 10) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Lens posts support up to ten images.',
    })
  }
  if (media.some(({ mimeType }) => !mimeType.startsWith('image/'))) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Lens currently supports image attachments only.',
    })
  }
  const attachments = await Promise.all(
    media.map(async (file) => {
      const mimeType = imageMimeTypes.find(
        (supportedType) => supportedType === file.mimeType,
      )
      if (!mimeType) {
        throw createError({
          statusCode: 400,
          statusMessage: `Lens does not support ${file.mimeType || 'this image type'}.`,
        })
      }
      const bytes = new Uint8Array(file.data.length)
      bytes.set(file.data)
      const lensFile = new globalThis.File([bytes.buffer], file.filename, {
        type: file.mimeType,
      })
      const upload = await storageClient.uploadFile(lensFile, {
        acl: immutable(chains.mainnet.id),
      })
      return { item: upload.uri, type: mimeType }
    }),
  )
  const [firstAttachment, ...remainingAttachments] = attachments
  const metadata = firstAttachment
    ? image({
        content,
        title: content.slice(0, 80) || 'LocalCrosspost post',
        image: firstAttachment,
        ...(remainingAttachments.length
          ? { attachments: remainingAttachments }
          : {}),
      })
    : textOnly({ content })
  const upload = await storageClient.uploadAsJson(metadata, {
    acl: immutable(chains.mainnet.id),
  })
  if (!upload.uri)
    throw new Error('Lens storage did not return a metadata URI.')
  return upload.uri
}

const waitForTransaction = async (
  connection: ConnectionRow,
  session: LensSession,
  hash: string,
) => {
  const query = `query TransactionStatus($request: TransactionStatusRequest!) {
    transactionStatus(request: $request) {
      __typename
      ... on FinishedTransactionStatus { blockTimestamp }
      ... on PendingTransactionStatus { blockTimestamp }
      ... on NotIndexedYetStatus { reason }
      ... on FailedTransactionStatus { reason }
    }
  }`
  const startedAt = Date.now()
  let delay = 1000
  while (Date.now() - startedAt < 60000) {
    const data = await requestAuthenticatedLensApi<{
      transactionStatus?: { __typename: string; reason?: string }
    }>(connection, session, query, { request: { txHash: hash } })
    const status = data.transactionStatus
    if (status?.__typename === 'FinishedTransactionStatus') return
    if (status?.__typename === 'FailedTransactionStatus') {
      throw new Error(status.reason || 'Lens transaction failed.')
    }
    await new Promise((resolve) => setTimeout(resolve, delay))
    delay = Math.min(delay * 2, 10000)
  }
  throw new Error(
    'Lens post confirmation timed out. Check the account before retrying.',
  )
}

export const connectLensSession = async (
  userId: string,
  session: LensSession,
) => {
  const addressPattern = /^0x[\da-f]{40}$/i
  if (
    typeof session.accountAddress !== 'string' ||
    typeof session.walletAddress !== 'string' ||
    typeof session.accessToken !== 'string' ||
    typeof session.refreshToken !== 'string' ||
    (typeof session.accountHandle !== 'undefined' &&
      typeof session.accountHandle !== 'string') ||
    (typeof session.accountName !== 'undefined' &&
      typeof session.accountName !== 'string') ||
    (typeof session.accountAvatarUrl !== 'undefined' &&
      typeof session.accountAvatarUrl !== 'string') ||
    !addressPattern.test(session.accountAddress) ||
    !addressPattern.test(session.walletAddress) ||
    !session.accessToken ||
    !session.refreshToken ||
    session.accessToken.length > 10000 ||
    session.refreshToken.length > 10000 ||
    (session.accountHandle?.length ?? 0) > 256 ||
    (session.accountName?.length ?? 0) > 256 ||
    (session.accountAvatarUrl !== undefined &&
      (session.accountAvatarUrl.length > 2048 ||
        !/^https?:\/\//i.test(session.accountAvatarUrl)))
  ) {
    throw createError({
      statusCode: 400,
      statusMessage: 'The Lens authentication session is incomplete.',
    })
  }
  const metadata = {
    accountAddress: session.accountAddress,
    walletAddress: session.walletAddress,
    accountHandle: session.accountHandle,
    accountName: session.accountName,
    accountAvatarUrl: session.accountAvatarUrl,
  }
  await saveConnection({
    userId,
    platform: 'lens',
    encryptedSecret: sealSecret(session),
    metadata,
  })
  return metadata
}

export const postLens = async (
  connection: ConnectionRow,
  content: string,
  media: UploadedMedia[] = [],
) => {
  const session = openSecret<LensSession>(connection.encryptedSecret)
  const contentUri = await uploadLensMetadata(content, media)
  const data = await requestAuthenticatedLensApi<{
    post?: {
      __typename: string
      hash?: string
      reason?: string
    }
  }>(
    connection,
    session,
    `mutation CreatePost($request: CreatePostRequest!) {
    post(request: $request) {
      __typename
      ... on PostResponse { hash }
      ... on TransactionWillFail { reason }
    }
  }`,
    { request: { contentUri } },
  )
  const result = data.post
  if (!result) throw new Error('Lens API did not return a post result.')
  if (result.__typename === 'TransactionWillFail') {
    throw new Error(result.reason || 'Lens rejected the post.')
  }
  if (result.__typename !== 'PostResponse' || !result.hash) {
    throw new Error(
      'Lens did not process this post as Signless. Reconnect and enable Signless before posting.',
    )
  }
  await waitForTransaction(connection, session, result.hash)
  return { hash: result.hash }
}
