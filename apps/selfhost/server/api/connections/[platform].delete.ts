import { createError } from 'h3'
import { assertSameOrigin, requireUser } from '../../utils/auth'
import { deleteConnection } from '../../utils/repository'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const user = await requireUser(event)
  const platform = getRouterParam(event, 'platform')
  if (
    !platform ||
    !['bsky', 'buffer', 'lens', 'storage', 'threads', 'farcaster', 'mastodon'].includes(
      platform,
    )
  ) {
    throw createError({
      statusCode: 404,
      statusMessage: 'Connection not found.',
    })
  }
  await deleteConnection(user.id, platform)
  return { ok: true }
})
