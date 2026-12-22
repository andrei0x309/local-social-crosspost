import { createError, getQuery, getRouterParam, setResponseHeader } from 'h3'
import { timingSafeEqual } from 'node:crypto'
import { hashSessionToken, openSecret, sealSecret } from '../../utils/crypto'
import {
  claimCredentialRefresh,
  claimRefreshAccounts,
  getApiPrefix,
  listConnections,
  replaceConnectionSecret,
} from '../../utils/repository'
import { refreshLensSession } from '../../utils/providers/lens'
import {
  refreshThreadsToken,
  type ThreadsSession,
} from '../../../../../packages/shared/src/utils/requests/threads-api'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  setResponseHeader(event, 'Referrer-Policy', 'no-referrer')
  const configured = process.env.CREDENTIAL_REFRESH_SECRET
  if (!configured || configured.length < 32 || configured.length > 512) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Set CREDENTIAL_REFRESH_SECRET to 32-512 characters.',
    })
  }
  const secret = getQuery(event).secret
  if (
    typeof secret !== 'string' ||
    secret.length > 512 ||
    !timingSafeEqual(
      Buffer.from(hashSessionToken(secret), 'hex'),
      Buffer.from(hashSessionToken(configured), 'hex'),
    )
  )
    throw createError({
      statusCode: 401,
      statusMessage: 'Invalid scheduler secret.',
    })
  const prefix = await getApiPrefix()
  const routePrefix = getRouterParam(event, 'prefix')
  if (
    (routePrefix !== undefined && (!prefix || routePrefix !== prefix)) ||
    (routePrefix === undefined && prefix)
  ) {
    throw createError({ statusCode: 404, statusMessage: 'Not found.' })
  }
  if (!(await claimCredentialRefresh())) {
    setResponseHeader(event, 'Retry-After', 300)
    throw createError({
      statusCode: 429,
      statusMessage:
        'Credential refresh is limited to once every five minutes.',
    })
  }
  const accounts = await claimRefreshAccounts()
  const signal = AbortSignal.timeout(8000)
  const results = await Promise.all(
    accounts.map(async (account) => {
      const connections = await listConnections(account.id)
      const targets = connections.filter(
        (connection) =>
          connection.platform === 'lens' ||
          (connection.platform === 'threads' &&
            (JSON.parse(connection.metadata) as { mode?: string }).mode ===
              'direct'),
      )
      const platforms = await Promise.all(
        targets.map(async (connection) => {
          try {
            if (connection.platform === 'lens') {
              const session = openSecret<
                Parameters<typeof refreshLensSession>[0]
              >(connection.encryptedSecret)
              const updated = await refreshLensSession(session, signal)
              if (
                !(await replaceConnectionSecret(
                  connection,
                  sealSecret(updated),
                ))
              )
                throw new Error('Connection changed during refresh.')
              return { platform: 'lens', status: 'refreshed' }
            }
            const session = openSecret<ThreadsSession>(
              connection.encryptedSecret,
            )
            const updated = await refreshThreadsToken(session, signal)
            if (updated === session)
              return { platform: 'threads', status: 'not_due' }
            if (
              !(await replaceConnectionSecret(connection, sealSecret(updated)))
            )
              throw new Error('Connection changed during refresh.')
            return { platform: 'threads', status: 'refreshed' }
          } catch {
            console.error(
              `Scheduled ${connection.platform} credential refresh failed for user ${account.id}.`,
            )
            return {
              platform: connection.platform,
              status: 'failed',
              error: 'Refresh failed. Reconnect if the problem persists.',
            }
          }
        }),
      )
      return { userId: account.id, platforms }
    }),
  )
  return { results }
})
