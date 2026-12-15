import { requireAdmin } from '../../utils/auth'
import { listUsers } from '../../utils/repository'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  return listUsers()
})
