import assert from 'node:assert/strict'
import { createApp, eventHandler, toWebHandler } from 'h3'
import { hashSessionToken, openSecret, sealSecret } from './crypto'
import { requirePostingUser, requireUser } from './auth'
import { connectBuffer } from './providers/buffer'
import {
  createApiToken,
  createInitialAdmin,
  createSession,
  createUser,
  deleteApiToken,
  findApiTokenUser,
  getUserPreference,
  listApiTokens,
  saveApiPrefix,
  saveUserPreference,
  claimCredentialRefresh,
  claimRefreshAccounts,
  deleteConnection,
  getConnection,
  replaceConnectionSecret,
  saveConnection,
} from './repository'

const app = createApp()
app.use(
  '/read',
  eventHandler(async (event) => ({ id: (await requireUser(event)).id })),
)
app.use(
  '/write',
  eventHandler(async (event) => ({ id: (await requireUser(event)).id })),
)
app.use(
  '/posting',
  eventHandler(async (event) => ({ id: (await requirePostingUser(event)).id })),
)
app.use(
  '/prefixed',
  eventHandler(async (event) => {
    event.context.params = { prefix: 'private-api' }
    return { id: (await requirePostingUser(event)).id }
  }),
)
const handle = toWebHandler(app)
const admin = await createInitialAdmin('admin-test', 'unused')
assert.ok(admin)
const adminId = admin.id
const demoId = (await createUser('demo-test', 'unused', 'demo')).id
await createSession(
  demoId,
  hashSessionToken('demo-session'),
  new Date(Date.now() + 60000).toISOString(),
)

const demoHeaders = { cookie: 'localcrosspost_session=demo-session' }
assert.equal(
  (await handle(new Request('http://localhost/read', { headers: demoHeaders })))
    .status,
  200,
)
assert.equal(
  (
    await handle(
      new Request('http://localhost/write', {
        method: 'POST',
        headers: demoHeaders,
      }),
    )
  ).status,
  403,
)
assert.equal(
  (
    await handle(
      new Request('http://localhost/posting', {
        method: 'POST',
        headers: demoHeaders,
      }),
    )
  ).status,
  403,
)

const token = `lc_${'a'.repeat(43)}`
const saved = await createApiToken(adminId, 'test', hashSessionToken(token))
assert.equal((await findApiTokenUser(hashSessionToken(token)))?.id, adminId)
assert.deepEqual(await listApiTokens(adminId), [saved])
const headers = { authorization: `Bearer ${token}` }
assert.equal(
  (
    await handle(
      new Request('http://localhost/posting', { method: 'POST', headers }),
    )
  ).status,
  200,
)
assert.equal(
  (
    await handle(
      new Request('http://localhost/write', { method: 'POST', headers }),
    )
  ).status,
  401,
)
await saveApiPrefix('private-api')
assert.equal(
  (
    await handle(
      new Request('http://localhost/posting', { method: 'POST', headers }),
    )
  ).status,
  404,
)
assert.equal(
  (
    await handle(
      new Request('http://localhost/prefixed', { method: 'POST', headers }),
    )
  ).status,
  200,
)
assert.equal(
  (
    await handle(
      new Request('http://localhost/prefixed', {
        method: 'POST',
        headers: demoHeaders,
      }),
    )
  ).status,
  401,
)
await saveApiPrefix('')
await deleteApiToken(demoId, saved.id)
assert.equal((await listApiTokens(adminId)).length, 1)
await deleteApiToken(adminId, saved.id)
assert.equal(
  (
    await handle(
      new Request('http://localhost/posting', { method: 'POST', headers }),
    )
  ).status,
  401,
)

await saveUserPreference(adminId, {
  retainPlatforms: true,
  platforms: ['bsky'],
})
assert.deepEqual(await getUserPreference(adminId), {
  retainPlatforms: true,
  platforms: ['bsky'],
})
assert.deepEqual(await getUserPreference(demoId), {
  retainPlatforms: false,
  platforms: [],
})

const now = new Date('2026-01-01T00:00:00.000Z')
const claims = await Promise.all([
  claimCredentialRefresh(now),
  claimCredentialRefresh(now),
])
assert.equal(claims.filter(Boolean).length, 1)
assert.equal(
  await claimCredentialRefresh(new Date(now.getTime() + 299999)),
  false,
)
assert.equal(
  await claimCredentialRefresh(new Date(now.getTime() + 300000)),
  true,
)
await saveConnection({
  userId: adminId,
  platform: 'lens',
  encryptedSecret: 'old',
  metadata: {},
})
const original = await getConnection(adminId, 'lens')
assert.ok(original)
await saveConnection({
  userId: adminId,
  platform: 'lens',
  encryptedSecret: 'new',
  metadata: {},
})
assert.equal(await replaceConnectionSecret(original, 'stale'), false)
assert.equal((await getConnection(adminId, 'lens'))?.encryptedSecret, 'new')

Reflect.set(globalThis, 'defineEventHandler', eventHandler)
const lensDeleteHandler = (await import('../api/connections/lens.delete'))
  .default
app.use('/api/connections/lens', lensDeleteHandler)
await createSession(
  adminId,
  hashSessionToken('admin-session'),
  new Date(Date.now() + 60000).toISOString(),
)
await saveConnection({
  userId: demoId,
  platform: 'lens',
  encryptedSecret: 'demo',
  metadata: {},
})
const adminHeaders = { cookie: 'localcrosspost_session=admin-session' }
assert.equal(
  (
    await handle(
      new Request('http://localhost/api/connections/lens', {
        method: 'DELETE',
      }),
    )
  ).status,
  401,
)
assert.equal(
  (
    await handle(
      new Request('http://localhost/api/connections/lens', {
        method: 'DELETE',
        headers: demoHeaders,
      }),
    )
  ).status,
  403,
)
assert.equal(
  (
    await handle(
      new Request('http://localhost/api/connections/lens', {
        method: 'DELETE',
        headers: { ...adminHeaders, origin: 'https://other.example' },
      }),
    )
  ).status,
  403,
)
assert.ok(await getConnection(adminId, 'lens'))
const disconnectResponse = await handle(
  new Request('http://localhost/api/connections/lens', {
    method: 'DELETE',
    headers: adminHeaders,
  }),
)
assert.equal(disconnectResponse.status, 200)
assert.deepEqual(await disconnectResponse.json(), { ok: true })
assert.equal(await getConnection(adminId, 'lens'), undefined)
assert.ok(await getConnection(demoId, 'lens'))
await deleteConnection(demoId, 'lens')

await saveConnection({
  userId: adminId,
  platform: 'buffer',
  encryptedSecret: sealSecret({
    apiKey: 'test-key',
    selectedChannelId: 'missing',
    channels: [],
    channelsCachedAt: 0,
  }),
  metadata: {},
})
await assert.rejects(
  connectBuffer(adminId, 'test-key'),
  /No Buffer channels are available/,
)
await deleteConnection(adminId, 'buffer')

const rotationUsers = await Promise.all(
  Array.from({ length: 5 }, (_, i) => createUser(`rotation-${i}`, 'unused')),
)
for (const user of rotationUsers) {
  await saveConnection({
    userId: user.id,
    platform: 'lens',
    encryptedSecret: 'test',
    metadata: {},
  })
}
await saveConnection({
  userId: demoId,
  platform: 'lens',
  encryptedSecret: 'test',
  metadata: {},
})
const firstBatch = await claimRefreshAccounts(now)
const secondBatch = await claimRefreshAccounts(new Date(now.getTime() + 1))
assert.equal(firstBatch.length, 3)
assert.equal(secondBatch.length, 3)
assert.equal(
  firstBatch.some(({ id }) => id === demoId),
  false,
)
const remaining = rotationUsers.filter(
  (user) => !firstBatch.some(({ id }) => id === user.id),
)
assert.equal(remaining.length, 2)
assert.ok(
  remaining.every((user) => secondBatch.some(({ id }) => id === user.id)),
)
for (const user of rotationUsers) await deleteConnection(user.id, 'lens')
await deleteConnection(demoId, 'lens')

const refreshHandler = (await import('../api/credentials/refresh.post')).default
app.use('/refresh', refreshHandler)
const additional = await Promise.all(
  Array.from({ length: 3 }, (_, i) =>
    createUser(`schedule-extra-${i}`, 'unused'),
  ),
)
for (const user of additional) {
  await saveConnection({
    userId: user.id,
    platform: 'lens',
    encryptedSecret: sealSecret({
      accountAddress: 'test',
      walletAddress: 'test',
      accessToken: 'old',
      refreshToken: 'old-refresh',
    }),
    metadata: {},
  })
}
assert.equal((await claimRefreshAccounts(now)).length, 3)
const scheduledUser = await createUser('scheduled-test', 'unused')
await saveConnection({
  userId: scheduledUser.id,
  platform: 'lens',
  encryptedSecret: sealSecret({
    accountAddress: 'test',
    walletAddress: 'test',
    accessToken: 'old',
    refreshToken: 'old-refresh',
  }),
  metadata: {},
})
await saveConnection({
  userId: scheduledUser.id,
  platform: 'threads',
  encryptedSecret: sealSecret({
    userId: '123',
    username: 'test',
    accessToken: 'old-threads',
    refreshedAt: 0,
  }),
  metadata: { mode: 'direct' },
})
const previousFetch = globalThis.fetch
const refreshSignals: Array<AbortSignal | null | undefined> = []
globalThis.fetch = (async (input, init) => {
  refreshSignals.push(init?.signal)
  return String(input).includes('graph.threads.com')
    ? Response.json({ access_token: 'new-threads' })
    : Response.json({
        data: {
          refresh: {
            __typename: 'AuthenticationTokens',
            accessToken: 'new',
            refreshToken: 'new-refresh',
          },
        },
      })
}) as typeof fetch
try {
  delete process.env.CREDENTIAL_REFRESH_SECRET
  assert.equal(
    (await handle(new Request('http://localhost/refresh'))).status,
    503,
  )
  const secret = 'synthetic-scheduler-secret-1234567890'
  process.env.CREDENTIAL_REFRESH_SECRET = secret
  assert.equal(
    (await handle(new Request('http://localhost/refresh?secret=wrong'))).status,
    401,
  )
  const response = await handle(
    new Request(`http://localhost/refresh?secret=${secret}`),
  )
  assert.equal(response.status, 200)
  const result = (await response.json()) as {
    results: Array<{
      userId: string
      platforms: Array<{ platform: string; status: string }>
    }>
  }
  assert.equal(result.results.length, 3)
  assert.equal(refreshSignals.length, 4)
  assert.ok(refreshSignals.every((signal) => signal instanceof AbortSignal))
  const scheduledResult = result.results.find(
    ({ userId }) => userId === scheduledUser.id,
  )
  assert.ok(scheduledResult)
  assert.deepEqual(
    scheduledResult.platforms.sort((a, b) =>
      a.platform.localeCompare(b.platform),
    ),
    [
      { platform: 'lens', status: 'refreshed' },
      { platform: 'threads', status: 'refreshed' },
    ],
  )
  const renewedConnection = await getConnection(scheduledUser.id, 'lens')
  assert.ok(renewedConnection)
  const renewed = openSecret<{ refreshToken: string }>(
    renewedConnection.encryptedSecret,
  )
  assert.equal(renewed.refreshToken, 'new-refresh')
  const threadsConnection = await getConnection(scheduledUser.id, 'threads')
  assert.ok(threadsConnection)
  const threads = openSecret<{ accessToken: string }>(
    threadsConnection.encryptedSecret,
  )
  assert.equal(threads.accessToken, 'new-threads')
  const skipped = additional.find(
    (user) => !result.results.some(({ userId }) => userId === user.id),
  )
  assert.ok(skipped)
  const skippedConnection = await getConnection(skipped.id, 'lens')
  assert.ok(skippedConnection)
  const skippedSession = openSecret<{ refreshToken: string }>(
    skippedConnection.encryptedSecret,
  )
  assert.equal(skippedSession.refreshToken, 'old-refresh')
  assert.equal(
    (
      await handle(
        new Request(`http://localhost/refresh?secret=${secret}`, {
          method: 'POST',
        }),
      )
    ).status,
    429,
  )
} finally {
  globalThis.fetch = previousFetch
}
