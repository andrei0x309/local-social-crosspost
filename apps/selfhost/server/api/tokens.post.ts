import { randomBytes } from 'node:crypto'
import { createError, readBody, setResponseHeader } from 'h3'
import { assertSameOrigin, requireUser } from '../utils/auth'
import { hashSessionToken } from '../utils/crypto'
import { createApiToken } from '../utils/repository'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  assertSameOrigin(event)
  const user = await requireUser(event)
  const body = await readBody<{ name?: unknown }>(event)
  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  if (!name || name.length > 100)
    throw createError({
      statusCode: 400,
      statusMessage: 'Enter a token name of up to 100 characters.',
    })
  const secret = `lc_${randomBytes(32).toString('base64url')}`
  const token = await createApiToken(user.id, name, hashSessionToken(secret))
  return { ...token, secret }
})
