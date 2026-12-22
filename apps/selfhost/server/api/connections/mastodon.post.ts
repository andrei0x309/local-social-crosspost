import { createError, readBody } from 'h3'
import { connectMastodonToken } from '../../../../../packages/shared/src/utils/requests/mastodon-api'
import { assertSameOrigin, requireUser } from '../../utils/auth'
import { sealSecret } from '../../utils/crypto'
import { saveConnection } from '../../utils/repository'
import {
  mastodonConnectionError,
  requestMastodon,
} from '../../utils/providers/mastodon'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const user = await requireUser(event)
  const body = await readBody<{ instance?: unknown; token?: unknown }>(event)
  if (typeof body?.instance !== 'string' || typeof body.token !== 'string') {
    throw createError({
      statusCode: 400,
      statusMessage: 'Enter the Mastodon instance and access token.',
    })
  }
  let connection: Awaited<ReturnType<typeof connectMastodonToken>>
  try {
    connection = await connectMastodonToken(
      body.instance,
      body.token,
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
