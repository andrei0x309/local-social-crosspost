import { createError, readBody } from 'h3'
import { assertSameOrigin, requireUser } from '../../utils/auth'
import { connectBluesky } from '../../utils/providers/bluesky'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const user = await requireUser(event)
  const body = await readBody<{ identifier?: string; appPassword?: string }>(
    event,
  )
  const identifier =
    typeof body?.identifier === 'string' ? body.identifier.trim() : ''
  const appPassword =
    typeof body?.appPassword === 'string' ? body.appPassword.trim() : ''
  if (
    !identifier ||
    !appPassword ||
    identifier.length > 253 ||
    appPassword.length > 256
  ) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Enter your Bluesky handle or email and app password.',
    })
  }
  return connectBluesky(user.id, identifier, appPassword)
})
