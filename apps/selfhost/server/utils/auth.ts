import {
  createError,
  deleteCookie,
  getCookie,
  getRequestHeader,
  getRequestURL,
  getRouterParam,
  setCookie,
  type H3Event,
} from 'h3'
import { randomBytes } from 'node:crypto'
import {
  createSession,
  deleteSession,
  findApiTokenUser,
  findSessionUser,
  getApiPrefix,
} from './repository'
import { hashSessionToken } from './crypto'

const SESSION_COOKIE = 'localcrosspost_session'
const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 14

export interface AuthenticatedUser {
  id: string
  username: string
  role: string
  createdAt: string
}

export const assertSameOrigin = (event: H3Event) => {
  const origin = getRequestHeader(event, 'origin')
  if (!origin) return
  const requestUrl = getRequestURL(event)
  let originUrl: URL
  try {
    originUrl = new URL(origin)
  } catch {
    throw createError({
      statusCode: 403,
      statusMessage: 'Cross-origin requests are not allowed.',
    })
  }
  if (originUrl.origin !== requestUrl.origin) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Cross-origin requests are not allowed.',
    })
  }
}

export const setLoginSession = async (event: H3Event, userId: string) => {
  const token = randomBytes(32).toString('base64url')
  const tokenHash = hashSessionToken(token)
  const expiresAt = new Date(
    Date.now() + SESSION_DURATION_SECONDS * 1000,
  ).toISOString()
  await createSession(userId, tokenHash, expiresAt)
  const forwardedProto = getRequestHeader(event, 'x-forwarded-proto')
    ?.split(',')[0]
    ?.trim()
  const secure = forwardedProto
    ? forwardedProto === 'https'
    : getRequestURL(event).protocol === 'https:'

  setCookie(event, SESSION_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_DURATION_SECONDS,
  })
}

export const clearLoginSession = async (event: H3Event) => {
  const token = getCookie(event, SESSION_COOKIE)
  if (token) await deleteSession(hashSessionToken(token))
  deleteCookie(event, SESSION_COOKIE, { path: '/' })
}

export const getAuthenticatedUser = async (
  event: H3Event,
): Promise<AuthenticatedUser | undefined> => {
  const token = getCookie(event, SESSION_COOKIE)
  if (!token || token.length > 128) return undefined
  return findSessionUser(hashSessionToken(token))
}

export const requireUser = async (event: H3Event) => {
  const user = await getAuthenticatedUser(event)
  if (!user)
    throw createError({
      statusCode: 401,
      statusMessage: 'Sign in to continue.',
    })
  if (
    user.role === 'demo' &&
    !['GET', 'HEAD', 'OPTIONS'].includes(event.method)
  ) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Demo accounts are read-only.',
    })
  }
  return user
}

export const requireAdmin = async (event: H3Event) => {
  const user = await requireUser(event)
  if (user.role !== 'admin') {
    throw createError({
      statusCode: 403,
      statusMessage: 'Administrator access is required.',
    })
  }
  return user
}

export const requirePostingUser = async (event: H3Event) => {
  const authorization = getRequestHeader(event, 'authorization')
  const routePrefix = getRouterParam(event, 'prefix')
  if (routePrefix !== undefined || authorization) {
    const prefix = await getApiPrefix()
    if (
      (routePrefix !== undefined && (!prefix || routePrefix !== prefix)) ||
      (routePrefix === undefined && prefix)
    ) {
      throw createError({ statusCode: 404, statusMessage: 'Not found.' })
    }
    if (!authorization)
      throw createError({
        statusCode: 401,
        statusMessage: 'API token required.',
      })
  }
  if (!authorization) return requireUser(event)
  const match = /^Bearer (lc_[A-Za-z0-9_-]{43})$/.exec(authorization)
  const token = match?.[1]
  const user = token
    ? await findApiTokenUser(hashSessionToken(token))
    : undefined
  if (!user || user.role === 'demo')
    throw createError({ statusCode: 401, statusMessage: 'Invalid API token.' })
  return user
}
