import { createError, readBody } from 'h3'
import { assertSameOrigin, requireAdmin } from '../../utils/auth'
import { saveApiPrefix } from '../../utils/repository'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  await requireAdmin(event)
  const body = await readBody<{ prefix?: unknown }>(event)
  if (
    typeof body?.prefix !== 'string' ||
    (body.prefix !== '' && !/^[a-z0-9][a-z0-9_-]{0,62}$/.test(body.prefix)) ||
    body.prefix === 'api'
  ) {
    throw createError({
      statusCode: 400,
      statusMessage:
        'Use an empty prefix or 1–63 lowercase letters, digits, hyphens, or underscores; "api" is reserved.',
    })
  }
  await saveApiPrefix(body.prefix)
  return { prefix: body.prefix }
})
