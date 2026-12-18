import { setResponseHeader } from 'h3'
import { requireUser } from '../utils/auth'
import { listApiTokens } from '../utils/repository'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const user = await requireUser(event)
  return listApiTokens(user.id)
})
