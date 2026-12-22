import { createError, readBody } from 'h3'
import { assertSameOrigin, setLoginSession } from '../../utils/auth'
import { hashPassword } from '../../utils/crypto'
import {
  createInitialAdmin,
  getRegistrationState,
} from '../../utils/repository'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const body = await readBody<{ username?: string; password?: string }>(event)
  const username =
    typeof body?.username === 'string' ? body.username.trim().toLowerCase() : ''
  const password = typeof body?.password === 'string' ? body.password : ''

  if (!username || !/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) {
    throw createError({
      statusCode: 400,
      statusMessage:
        'Username must be 3-32 letters, numbers, dots, underscores, or hyphens.',
    })
  }
  if (password.length < 12 || password.length > 256) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Choose a password between 12 and 256 characters.',
    })
  }
  if (!(await getRegistrationState())) {
    throw createError({
      statusCode: 403,
      statusMessage:
        'Initial registration is closed. Ask an administrator to create your account.',
    })
  }

  const user = await createInitialAdmin(username, await hashPassword(password))
  if (!user) {
    throw createError({
      statusCode: 409,
      statusMessage:
        'Another account completed initial setup. Sign in instead.',
    })
  }
  await setLoginSession(event, user.id)
  return { id: user.id, username: user.username, role: user.role }
})
