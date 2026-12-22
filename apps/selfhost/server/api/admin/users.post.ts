import { createError, readBody } from 'h3'
import { assertSameOrigin, requireAdmin } from '../../utils/auth'
import { hashPassword } from '../../utils/crypto'
import { createUser, findUserByUsername } from '../../utils/repository'

const isUniqueConstraintError = (error: unknown) =>
  !!error &&
  typeof error === 'object' &&
  'code' in error &&
  ['23505', 'SQLITE_CONSTRAINT_UNIQUE', 'SQLITE_CONSTRAINT'].includes(
    String(error.code),
  )

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  await requireAdmin(event)
  const body = await readBody<{
    username?: string
    password?: string
    role?: string
  }>(event)
  const username =
    typeof body?.username === 'string' ? body.username.trim().toLowerCase() : ''
  const password = typeof body?.password === 'string' ? body.password : ''
  if (
    body?.role !== undefined &&
    body.role !== 'user' &&
    body.role !== 'demo'
  ) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Choose a regular or demo account.',
    })
  }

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
  if (await findUserByUsername(username)) {
    throw createError({
      statusCode: 409,
      statusMessage: 'That username is already in use.',
    })
  }

  try {
    const user = await createUser(
      username,
      await hashPassword(password),
      body?.role === 'demo' ? 'demo' : 'user',
    )
    return {
      id: user.id,
      username: user.username,
      role: user.role,
      createdAt: user.createdAt,
    }
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw createError({
        statusCode: 409,
        statusMessage: 'That username is already in use.',
      })
    }
    throw error
  }
})
