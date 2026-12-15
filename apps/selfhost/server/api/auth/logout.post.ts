import { assertSameOrigin, clearLoginSession } from '../../utils/auth'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  await clearLoginSession(event)
  return { ok: true }
})
