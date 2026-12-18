import { setResponseHeader } from 'h3'
import { requireUser } from '../utils/auth'
import { getApiPrefix } from '../utils/repository'

export default defineEventHandler(async (event) => {
  await requireUser(event)
  setResponseHeader(event, 'Cache-Control', 'no-store')
  return { prefix: await getApiPrefix() }
})
