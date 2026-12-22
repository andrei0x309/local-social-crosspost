import { createError, readBody } from 'h3'
import { assertSameOrigin, requireUser } from '../../utils/auth'
import { connectBuffer } from '../../utils/providers/buffer'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const user = await requireUser(event)
  const body = await readBody<{ apiKey?: string }>(event)
  if (
    typeof body?.apiKey !== 'string' ||
    !body.apiKey.trim() ||
    body.apiKey.length > 4096
  ) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Enter a Buffer API key.',
    })
  }
  return connectBuffer(user.id, body.apiKey)
})
