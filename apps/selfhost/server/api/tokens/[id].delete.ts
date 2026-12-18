import { getRouterParam } from 'h3'
import { assertSameOrigin, requireUser } from '../../utils/auth'
import { deleteApiToken } from '../../utils/repository'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const user = await requireUser(event)
  await deleteApiToken(user.id, getRouterParam(event, 'id') || '')
  return { ok: true }
})
