import { assertSameOrigin, requireUser } from '../../utils/auth'
import { deleteConnection } from '../../utils/repository'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const user = await requireUser(event)
  await deleteConnection(user.id, 'farcaster')
  return { ok: true }
})
