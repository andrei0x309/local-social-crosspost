import { createError, getRequestHeader, readMultipartFormData } from 'h3'
import { assertSameOrigin, requirePostingUser } from '../utils/auth'
import { getConnection } from '../utils/repository'
import { postBluesky } from '../utils/providers/bluesky'
import { postBufferWithMedia } from '../utils/providers/buffer'
import { postLens } from '../utils/providers/lens'
import { readPostForm } from '../utils/media'
import { openSecret, sealSecret } from '../utils/crypto'
import { saveConnection } from '../utils/repository'
import {
  publishThreads,
  refreshThreadsToken,
  type ThreadsSession,
} from '../../../../packages/shared/src/utils/requests/threads-api'
import type { StorageConnection } from '../../../../packages/shared/src/utils/requests/object-storage'
import {
  publishFarcaster,
  type FarcasterConnection,
} from '../../../../packages/shared/src/utils/requests/farcaster-api'
import {
  publishMastodon,
  type MastodonConnection,
} from '../../../../packages/shared/src/utils/requests/mastodon-api'
import { requestMastodon } from '../utils/providers/mastodon'

const errorMessage = (error: unknown) => {
  if (error && typeof error === 'object' && 'statusMessage' in error) {
    return String(error.statusMessage)
  }
  return error instanceof Error ? error.message : 'Provider request failed.'
}

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const user = await requirePostingUser(event)
  const contentLength = Number(getRequestHeader(event, 'content-length') || 0)
  if (contentLength > 105 * 1024 * 1024) {
    throw createError({
      statusCode: 413,
      statusMessage: 'The post upload is larger than 105 MB.',
    })
  }
  const {
    text,
    platforms: requestedPlatforms,
    files,
  } = readPostForm(await readMultipartFormData(event))
  const external = !!getRequestHeader(event, 'authorization')
  const platforms = [
    ...new Set(
      requestedPlatforms.map((platform) =>
        platform === 'x' ? 'buffer' : platform,
      ),
    ),
  ]
  if (
    !platforms.length ||
    platforms.some(
      (platform) =>
        ![
          'bsky',
          'buffer',
          'lens',
          'threads',
          'farcaster',
          'mastodon',
        ].includes(platform),
    )
  ) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Choose at least one supported connected platform.',
    })
  }

  const results = await Promise.all(
    platforms.map(async (platform) => {
      try {
        const connection = await getConnection(user.id, platform)
        if (!connection) {
          const platformName =
            platform === 'bsky'
              ? 'Bluesky'
              : platform === 'buffer'
                ? 'Buffer'
                : platform === 'threads'
                  ? 'Threads'
                  : platform === 'farcaster'
                    ? 'Farcaster'
                    : platform === 'mastodon'
                      ? 'Mastodon'
                      : 'Lens'
          throw createError({
            statusCode: 400,
            statusMessage: `Connect ${platformName} first.`,
          })
        }
        const threadsMode =
          platform === 'threads'
            ? (JSON.parse(connection.metadata) as { mode?: string }).mode
            : undefined
        if (
          platform === 'threads' &&
          threadsMode !== 'direct' &&
          threadsMode !== 'buffer'
        ) {
          throw createError({
            statusCode: 400,
            statusMessage:
              'The Threads connection is invalid. Reconnect Threads.',
          })
        }
        const post =
          platform === 'threads' && threadsMode === 'direct'
            ? await (async () => {
                const previous = openSecret<ThreadsSession>(
                  connection.encryptedSecret,
                )
                const session = await refreshThreadsToken(previous)
                if (session !== previous) {
                  await saveConnection({
                    userId: user.id,
                    platform: 'threads',
                    encryptedSecret: sealSecret(session),
                    metadata: { mode: 'direct', username: session.username },
                  })
                }
                const storageRow = files.length
                  ? await getConnection(user.id, 'storage')
                  : undefined
                const storage = storageRow
                  ? openSecret<StorageConnection>(storageRow.encryptedSecret)
                  : undefined
                return publishThreads(
                  session,
                  text,
                  files.map((file) => ({
                    filename: file.filename,
                    mimeType: file.mimeType,
                    bytes: file.data,
                  })),
                  storage,
                )
              })()
            : platform === 'mastodon'
              ? await publishMastodon(
                  openSecret<MastodonConnection>(connection.encryptedSecret),
                  text,
                  files.map((file) => ({
                    name: file.filename,
                    type: file.mimeType,
                    bytes: file.data,
                  })),
                  requestMastodon,
                )
              : platform === 'farcaster'
                ? await publishFarcaster(
                    openSecret<FarcasterConnection>(connection.encryptedSecret),
                    text,
                    files.map(
                      (file) =>
                        new File([new Uint8Array(file.data)], file.filename, {
                          type: file.mimeType,
                        }),
                    ),
                  )
                : platform === 'bsky'
                  ? await postBluesky(connection, text, files)
                  : platform === 'buffer' || platform === 'threads'
                    ? await postBufferWithMedia(connection, text, files)
                    : await postLens(connection, text, files)
        return {
          platform: external && platform === 'buffer' ? 'x' : platform,
          ok: true,
          post,
        }
      } catch (error) {
        return {
          platform: external && platform === 'buffer' ? 'x' : platform,
          ok: false,
          error: errorMessage(error),
        }
      }
    }),
  )
  return { results }
})
