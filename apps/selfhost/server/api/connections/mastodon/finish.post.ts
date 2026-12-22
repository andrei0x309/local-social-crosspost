import { createError, readBody } from 'h3'
import {
  finishMastodonOAuth,
  type MastodonOAuth,
} from '../../../../../../packages/shared/src/utils/requests/mastodon-api'
import { assertSameOrigin, requireUser } from '../../../utils/auth'
import { openSecret, sealSecret } from '../../../utils/crypto'
import { saveConnection } from '../../../utils/repository'
import {
  mastodonConnectionError,
  requestMastodon,
} from '../../../utils/providers/mastodon'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const user = await requireUser(event)
  const body = await readBody<{ state?: unknown; code?: unknown }>(event)
  if (
    typeof body?.state !== 'string' ||
    typeof body.code !== 'string' ||
    body.state.length > 20000
  ) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Enter the Mastodon authorization code.',
    })
  }
  const state = openSecret<{
    userId: string
    expiresAt: number
    pending: MastodonOAuth
  }>(body.state)
  if (
    state.userId !== user.id ||
    !state.pending ||
    typeof state.expiresAt !== 'number' ||
    state.expiresAt < Date.now()
  ) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Mastodon authorization expired. Start again.',
    })
  }
  let connection: Awaited<ReturnType<typeof finishMastodonOAuth>>
  try {
    connection = await finishMastodonOAuth(
      state.pending,
      body.code,
      requestMastodon,
    )
  } catch (error) {
    throw mastodonConnectionError(error)
  }
  const metadata = {
    instance: connection.instance,
    username: connection.username,
    profileUrl: connection.profileUrl,
  }
  await saveConnection({
    userId: user.id,
    platform: 'mastodon',
    encryptedSecret: sealSecret(connection),
    metadata,
  })
  return metadata
})
