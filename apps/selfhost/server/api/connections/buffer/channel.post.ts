import { createError, readBody } from 'h3'
import { assertSameOrigin, requireUser } from '../../../utils/auth'
import { selectBufferChannel } from '../../../utils/providers/buffer'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const user = await requireUser(event)
  const body = await readBody<{ channelId?: string }>(event)
  if (typeof body?.channelId !== 'string' || !body.channelId) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Select a Buffer channel.',
    })
  }
  return selectBufferChannel(user.id, body.channelId)
})
