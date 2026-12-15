import { createError, getRequestHeader, readMultipartFormData } from 'h3'
import { assertSameOrigin, requireUser } from '../utils/auth'
import { getConnection } from '../utils/repository'
import { postBluesky } from '../utils/providers/bluesky'
import { postBufferWithMedia } from '../utils/providers/buffer'
import { postLens } from '../utils/providers/lens'
import { readPostForm } from '../utils/media'

const errorMessage = (error: unknown) => {
  if (error && typeof error === 'object' && 'statusMessage' in error) {
    return String(error.statusMessage)
  }
  return error instanceof Error ? error.message : 'Provider request failed.'
}

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const user = await requireUser(event)
  const contentLength = Number(getRequestHeader(event, 'content-length') || 0)
  if (contentLength > 105 * 1024 * 1024) {
    throw createError({ statusCode: 413, statusMessage: 'The post upload is larger than 105 MB.' })
  }
  const { text, platforms, files } = readPostForm(await readMultipartFormData(event))
  if (!platforms.length || platforms.some((platform) => !['bsky', 'buffer', 'lens'].includes(platform))) {
    throw createError({ statusCode: 400, statusMessage: 'Choose at least one supported connected platform.' })
  }

  const results = await Promise.all(platforms.map(async (platform) => {
    try {
      const connection = await getConnection(user.id, platform)
      if (!connection) {
        const platformName = platform === 'bsky' ? 'Bluesky' : platform === 'buffer' ? 'Buffer' : 'Lens'
        throw createError({ statusCode: 400, statusMessage: `Connect ${platformName} first.` })
      }
      const post = platform === 'bsky'
        ? await postBluesky(connection, text, files)
        : platform === 'buffer'
          ? await postBufferWithMedia(connection, text, files)
          : await postLens(connection, text, files)
      return { platform, ok: true, post }
    } catch (error) {
      return { platform, ok: false, error: errorMessage(error) }
    }
  }))
  return { results }
})
