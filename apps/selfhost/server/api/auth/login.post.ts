import { createError, readBody } from 'h3'
import { assertSameOrigin, setLoginSession } from '../../utils/auth'
import { verifyPassword } from '../../utils/crypto'
import { findUserByUsername } from '../../utils/repository'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const body = await readBody<{ username?: string; password?: string }>(event)
  const username =
    typeof body?.username === 'string' ? body.username.trim().toLowerCase() : ''
  const password = typeof body?.password === 'string' ? body.password : ''
  if (!username || !password || password.length > 256) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Enter your username and password.',
    })
  }

  const user = await findUserByUsername(username)
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Invalid username or password.',
    })
  }
  await setLoginSession(event, user.id)
  return { id: user.id, username: user.username, role: user.role }
})
