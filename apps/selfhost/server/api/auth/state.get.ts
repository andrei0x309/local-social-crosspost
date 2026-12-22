import { getAuthenticatedUser } from '../../utils/auth'
import { getRegistrationState } from '../../utils/repository'

export default defineEventHandler(async (event) => ({
  registrationOpen: await getRegistrationState(),
  user: (await getAuthenticatedUser(event)) || null,
}))
