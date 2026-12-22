import { afterEach, expect, test } from 'bun:test'
import assert from 'node:assert/strict'
import {
  importSelfhostConnections,
  planSelfhostImport,
  selfhostImportUrl,
} from './selfhost-import'
import { readSecret, writeSecret } from './secret-storage'
import { FARCASTER_KEY } from './local-farcaster'
import { THREADS_SESSION_KEY } from './local-threads'
import { BUFFER_THREADS_CONNECTION_KEY } from './buffer'
import { MASTODON_KEY } from './local-mastodon'

const originalFetch = globalThis.fetch
const originalStorage = Object.getOwnPropertyDescriptor(
  globalThis,
  'localStorage',
)

afterEach(() => {
  globalThis.fetch = originalFetch
  if (originalStorage)
    Object.defineProperty(globalThis, 'localStorage', originalStorage)
  else Reflect.deleteProperty(globalThis, 'localStorage')
})

const setupStorage = () => {
  const values: Record<string, string> = {}
  Object.defineProperties(values, {
    getItem: { value: (key: string) => values[key] ?? null },
    setItem: {
      configurable: true,
      value: (key: string, value: string) => {
        values[key] = value
      },
    },
    removeItem: {
      value: (key: string) => {
        delete values[key]
      },
    },
  })
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: values,
  })
}

test('requires HTTPS and rejects URLs containing credentials or query parameters', () => {
  expect(selfhostImportUrl('https://crosspost.example/app/')).toBe(
    'https://crosspost.example/app/api/mobile/import',
  )
  for (const url of [
    'http://example.com',
    'https://user:pass@example.com',
    'https://example.com/?token=secret',
  ]) {
    expect(() => selfhostImportUrl(url)).toThrow()
  }
})

test('rejects invalid and duplicate connections before writing', () => {
  const farcaster = {
    platform: 'farcaster',
    secret: { fid: 1, username: 'test', token: 'token' },
  }
  expect(() =>
    planSelfhostImport({ version: 1, connections: [farcaster, farcaster] }),
  ).toThrow()
  expect(() =>
    planSelfhostImport({
      version: 1,
      connections: [{ platform: 'threads', mode: 'direct', secret: {} }],
    }),
  ).toThrow()
})

test('maps Mastodon secrets into the mobile store and rejects unsafe instances', () => {
  const secret = {
    instance: 'https://social.example',
    username: 'alice',
    accessToken: 'token',
  }
  const changes = planSelfhostImport({
    version: 1,
    connections: [{ platform: 'mastodon', secret }],
  })
  expect(changes[0]?.key).toBe(MASTODON_KEY)
  const saved = changes[0]?.value
  assert.ok(saved)
  expect(JSON.parse(saved).profileUrl).toBe('https://social.example/@alice')
  expect(() =>
    planSelfhostImport({
      version: 1,
      connections: [
        {
          platform: 'mastodon',
          secret: { ...secret, instance: 'http://social.example' },
        },
      ],
    }),
  ).toThrow()
})

test('overwrites conflicts, switches Threads method, and retains unrelated secrets', async () => {
  setupStorage()
  await writeSecret(FARCASTER_KEY, 'old')
  await writeSecret(THREADS_SESSION_KEY, 'old-direct')
  await writeSecret('unrelated', 'keep')
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    expect(init?.redirect).toBe('error')
    return Response.json({
      version: 1,
      connections: [
        {
          platform: 'farcaster',
          secret: { fid: 42, username: 'test', token: 'new' },
        },
        {
          platform: 'threads',
          mode: 'buffer',
          secret: {
            apiKey: 'key',
            selectedChannelId: 'channel',
            channelsCachedAt: 1,
            channels: [
              { id: 'channel', name: 'Threads', organizationId: 'org' },
            ],
          },
        },
      ],
    })
  }) as typeof fetch
  expect(
    await importSelfhostConnections('https://example.com', 'user', 'password'),
  ).toBe(2)
  const farcaster = await readSecret(FARCASTER_KEY)
  assert.ok(farcaster)
  expect(JSON.parse(farcaster).token).toBe('new')
  expect(await readSecret(THREADS_SESSION_KEY)).toBeUndefined()
  const threads = await readSecret(BUFFER_THREADS_CONNECTION_KEY)
  assert.ok(threads)
  expect(JSON.parse(threads).selectedChannelId).toBe('channel')
  expect(await readSecret('unrelated')).toBe('keep')
})

test('restores previous secrets when a secure-storage write fails', async () => {
  setupStorage()
  await writeSecret(FARCASTER_KEY, 'old')
  await writeSecret(THREADS_SESSION_KEY, 'old-direct')
  const storage = globalThis.localStorage
  const setItem = storage.setItem
  let failed = false
  Object.defineProperty(storage, 'setItem', {
    configurable: true,
    value: (key: string, value: string) => {
      if (key.endsWith(BUFFER_THREADS_CONNECTION_KEY) && !failed) {
        failed = true
        throw new Error('Storage unavailable')
      }
      setItem.call(storage, key, value)
    },
  })
  globalThis.fetch = (async () =>
    Response.json({
      version: 1,
      connections: [
        {
          platform: 'farcaster',
          secret: { fid: 42, username: 'test', token: 'new' },
        },
        {
          platform: 'threads',
          mode: 'buffer',
          secret: {
            apiKey: 'key',
            selectedChannelId: 'channel',
            channelsCachedAt: 1,
            channels: [
              { id: 'channel', name: 'Threads', organizationId: 'org' },
            ],
          },
        },
      ],
    })) as typeof fetch
  await expect(
    importSelfhostConnections('https://example.com', 'user', 'password'),
  ).rejects.toThrow('Your previous connections were restored')
  expect(await readSecret(FARCASTER_KEY)).toBe('old')
  expect(await readSecret(THREADS_SESSION_KEY)).toBe('old-direct')
  expect(await readSecret(BUFFER_THREADS_CONNECTION_KEY)).toBeUndefined()
})
