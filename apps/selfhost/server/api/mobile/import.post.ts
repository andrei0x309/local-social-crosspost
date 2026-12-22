import { createError, readBody, setResponseHeader } from 'h3'
import { assertSameOrigin } from '../../utils/auth'
import { openSecret, verifyPassword } from '../../utils/crypto'
import { findUserByUsername, listConnections } from '../../utils/repository'

const supported = new Set([
  'bsky',
  'lens',
  'buffer',
  'threads',
  'farcaster',
  'mastodon',
  'storage',
])

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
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
  if (user.role === 'demo') {
    throw createError({
      statusCode: 403,
      statusMessage: 'Demo accounts are read-only.',
    })
  }
  const connections = await listConnections(user.id)
  if (connections.some(({ platform }) => !supported.has(platform))) {
    throw createError({
      statusCode: 422,
      statusMessage:
        'This server has connections that this mobile import does not support.',
    })
  }
  return {
    version: 1,
    connections: connections.map(({ platform, metadata, encryptedSecret }) => ({
      platform,
      ...(platform === 'threads'
        ? { mode: (JSON.parse(metadata) as { mode?: unknown }).mode }
        : {}),
      secret: openSecret<unknown>(encryptedSecret),
    })),
  }
})
