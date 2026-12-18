import { requireUser } from '../utils/auth'
import { getUserPreference } from '../utils/repository'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  return getUserPreference(user.id)
})
