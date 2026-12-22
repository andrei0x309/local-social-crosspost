import { afterEach, expect, test } from 'bun:test'
import assert from 'node:assert/strict'
import { LOCAL_ACCOUNTS_KEY, submitBlueskyPost } from './bsky'
import { readSecret, writeSecret } from './secret-storage'

const originalFetch = globalThis.fetch
const originalStorage = Object.getOwnPropertyDescriptor(
  globalThis,
  'localStorage',
)

class TestStorage {
  [key: string]: unknown
  getItem(key: string) {
    return typeof this[key] === 'string' ? this[key] : null
  }
  setItem(key: string, value: string) {
    this[key] = value
  }
  removeItem(key: string) {
    delete this[key]
  }
}

const session = {
  did: 'did:plc:test',
  handle: 'test.bsky.social',
  accessJwt: 'old-access',
  refreshJwt: 'old-refresh',
  identifier: 'test.bsky.social',
  appPassword: 'test-password',
}

afterEach(() => {
  globalThis.fetch = originalFetch
  if (originalStorage)
    Object.defineProperty(globalThis, 'localStorage', originalStorage)
  else Reflect.deleteProperty(globalThis, 'localStorage')
})

test('renews an expired Bluesky session with the app password and saves it', async () => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: new TestStorage(),
    configurable: true,
  })
  await writeSecret(LOCAL_ACCOUNTS_KEY, JSON.stringify({ bsky: session }))
  const calls: string[] = []
  globalThis.fetch = (async (input, init) => {
    const url = String(input)
    calls.push(url)
    if (url.endsWith('refreshSession'))
      return Response.json({ error: 'ExpiredToken' }, { status: 400 })
    if (url.endsWith('createSession')) {
      expect(JSON.parse(String(init?.body)).password).toBe('test-password')
      return Response.json({
        ...session,
        accessJwt: 'new-access',
        refreshJwt: 'new-refresh',
      })
    }
    return new Headers(init?.headers).get('Authorization') ===
      'Bearer old-access'
      ? Response.json(
          { error: 'ExpiredToken', message: 'Token expired' },
          { status: 400 },
        )
      : Response.json({ uri: 'at://post', cid: 'cid' })
  }) as typeof fetch
  expect(await submitBlueskyPost({ content: 'hello' })).toEqual({
    uri: 'at://post',
    cid: 'cid',
  })
  expect(calls.map((url) => url.split('/').pop())).toEqual([
    'com.atproto.repo.createRecord',
    'com.atproto.server.refreshSession',
    'com.atproto.server.createSession',
    'com.atproto.repo.createRecord',
  ])
  const saved = await readSecret(LOCAL_ACCOUNTS_KEY)
  assert.ok(saved)
  expect(JSON.parse(saved).bsky).toMatchObject({
    accessJwt: 'new-access',
    refreshJwt: 'new-refresh',
    appPassword: 'test-password',
  })
})

test('keeps saved credentials when renewal fails', async () => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: new TestStorage(),
    configurable: true,
  })
  await writeSecret(LOCAL_ACCOUNTS_KEY, JSON.stringify({ bsky: session }))
  globalThis.fetch = (async () =>
    Response.json({ error: 'ExpiredToken' }, { status: 401 })) as typeof fetch
  await expect(submitBlueskyPost({ content: 'hello' })).rejects.toThrow(
    'Reconnect',
  )
  const saved = await readSecret(LOCAL_ACCOUNTS_KEY)
  assert.ok(saved)
  expect(JSON.parse(saved).bsky).toEqual(session)
})

test('does not refresh on unrelated bad requests', async () => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: new TestStorage(),
    configurable: true,
  })
  await writeSecret(LOCAL_ACCOUNTS_KEY, JSON.stringify({ bsky: session }))
  let calls = 0
  globalThis.fetch = (async () => {
    calls++
    return Response.json(
      { error: 'InvalidRequest', message: 'Invalid post' },
      { status: 400 },
    )
  }) as typeof fetch
  await expect(submitBlueskyPost({ content: 'hello' })).rejects.toThrow(
    'Invalid post',
  )
  expect(calls).toBe(1)
})
