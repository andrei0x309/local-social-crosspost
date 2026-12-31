import { createError, getRequestURL, getRouterParam } from 'h3'
import { assertSameOrigin, requireUser } from '../../utils/auth'
import { deleteApiToken } from '../../utils/repository'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const user = await requireUser(event)
  const id =
    getRouterParam(event, 'id') ||
    decodeURIComponent(getRequestURL(event).pathname.split('/').pop() || '')
  if (!id) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Token ID is required.',
    })
  }
  await deleteApiToken(user.id, id)
  return { ok: true }
})