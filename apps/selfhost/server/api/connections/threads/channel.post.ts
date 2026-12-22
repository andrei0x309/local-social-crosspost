import { createError, readBody } from 'h3'
import { assertSameOrigin, requireUser } from '../../../utils/auth'
import { selectBufferChannel } from '../../../utils/providers/buffer'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const user = await requireUser(event)
  const body = await readBody<{ channelId?: string }>(event)
  if (
    typeof body?.channelId !== 'string' ||
    !body.channelId.trim() ||
    body.channelId.length > 512
  ) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Choose a Threads channel.',
    })
  }
  return selectBufferChannel(user.id, body.channelId, 'threads')
})
