import { createError, readBody } from 'h3'
import { assertSameOrigin, requireUser } from '../utils/auth'
import { saveUserPreference } from '../utils/repository'

const platforms = new Set([
  'bsky',
  'buffer',
  'threads',
  'mastodon',
  'farcaster',
  'lens',
])

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const user = await requireUser(event)
  const body = await readBody<{
    retainPlatforms?: unknown
    platforms?: unknown
  }>(event)
  if (
    typeof body?.retainPlatforms !== 'boolean' ||
    !Array.isArray(body.platforms) ||
    body.platforms.some(
      (platform) => typeof platform !== 'string' || !platforms.has(platform),
    ) ||
    new Set(body.platforms).size !== body.platforms.length
  ) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid posting preferences.',
    })
  }
  await saveUserPreference(user.id, {
    retainPlatforms: body.retainPlatforms,
    platforms: body.retainPlatforms ? body.platforms : [],
  })
  return { ok: true }
})
