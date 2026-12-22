import { createError, readBody } from 'h3'
import { beginMastodonOAuth } from '../../../../../../packages/shared/src/utils/requests/mastodon-api'
import { assertSameOrigin, requireUser } from '../../../utils/auth'
import { sealSecret } from '../../../utils/crypto'
import {
  mastodonConnectionError,
  requestMastodon,
} from '../../../utils/providers/mastodon'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const user = await requireUser(event)
  const body = await readBody<{ instance?: unknown }>(event)
  if (typeof body?.instance !== 'string')
    throw createError({
      statusCode: 400,
      statusMessage: 'Enter a Mastodon instance.',
    })
  let authorization: Awaited<ReturnType<typeof beginMastodonOAuth>>
  try {
    authorization = await beginMastodonOAuth(body.instance, requestMastodon)
  } catch (error) {
    throw mastodonConnectionError(error)
  }
  const { authorizationUrl, pending } = authorization
  return {
    authorizationUrl,
    state: sealSecret({
      userId: user.id,
      expiresAt: Date.now() + 10 * 60_000,
      pending,
    }),
  }
})
