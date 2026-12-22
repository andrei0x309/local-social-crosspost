import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { setTimeout as nodeSetTimeout } from 'node:timers'
import {
  connectThreadsToken,
  publishThreads,
  refreshThreadsToken,
  type ThreadsSession,
} from './threads-api'
import type { StorageConnection } from './object-storage'

const originalFetch = globalThis.fetch
const session: ThreadsSession = {
  accessToken: 'test-token',
  userId: '123',
  username: 'tester',
  refreshedAt: Date.now(),
}
const storage: StorageConnection = {
  provider: 'r2',
  endpoint: 'https://test.r2.cloudflarestorage.com',
  region: 'auto',
  bucket: 'bucket',
  accessKeyId: 'key',
  secretAccessKey: 'secret',
}

afterEach(() => {
  globalThis.fetch = originalFetch
})

const accelerateTimers = (delays?: number[]) => {
  const original = globalThis.setTimeout
  function run<T extends unknown[]>(
    callback: (...args: T) => void,
    ms?: number,
    ...args: T
  ): NodeJS.Timeout
  function run(callback: () => void, ms?: number): NodeJS.Timeout
  function run(callback: TimerHandler, ms?: number, ...args: unknown[]): number
  function run(
    callback: TimerHandler,
    ms?: number,
    ...args: unknown[]
  ): NodeJS.Timeout | number {
    if (typeof callback !== 'function')
      throw new Error('Expected a timer callback.')
    delays?.push(Number(ms))
    return nodeSetTimeout(callback, 0, ...args)
  }
  const accelerated: typeof setTimeout = Object.assign(run, {
    __promisify__: original.__promisify__,
  })
  return spyOn(globalThis, 'setTimeout').mockImplementation(accelerated)
}

describe('Threads API', () => {
  test('validates tester profile and refreshes an older token', async () => {
    const calls: string[] = []
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input)
      calls.push(url)
      expect(new Headers(init?.headers).get('Authorization')).toBe(
        'Bearer test-token',
      )
      return Response.json(
        url.includes('refresh_access_token')
          ? { access_token: 'refreshed' }
          : { id: '123', username: 'tester' },
      )
    }) as typeof fetch
    expect((await connectThreadsToken('test-token')).userId).toBe('123')
    expect(
      (await refreshThreadsToken({ ...session, refreshedAt: 0 })).accessToken,
    ).toBe('refreshed')
    expect(calls[1]).toContain('grant_type=th_refresh_token')
  })

  test('uploads media to storage, waits for processing and cleans up after publication', async () => {
    const timer = accelerateTimers()
    const calls: Array<{ url: string; method: string; body?: string }> = []
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = input instanceof Request ? input.url : String(input)
      const method =
        input instanceof Request ? input.method : init?.method || 'GET'
      calls.push({
        url,
        method,
        body: typeof init?.body === 'string' ? init.body : undefined,
      })
      if (url.includes('r2.cloudflarestorage.com'))
        return new Response('', { status: 200 })
      if (url.includes('threads_publish')) return Response.json({ id: '900' })
      if (method === 'POST') return Response.json({ id: '456' })
      return Response.json({ status: 'FINISHED' })
    }) as typeof fetch
    try {
      const result = await publishThreads(
        session,
        'Hello',
        [
          {
            filename: 'photo.jpg',
            mimeType: 'image/jpeg',
            bytes: new Uint8Array([1, 2, 3]),
          },
        ],
        storage,
      )
      expect(result.id).toBe('900')
      expect(timer).not.toHaveBeenCalled()
      const create = calls.find(
        (call) => call.method === 'POST' && call.url.endsWith('/threads'),
      )
      const form = new URLSearchParams(create?.body)
      expect(form.get('media_type')).toBe('IMAGE')
      expect(form.get('image_url')).toContain('X-Amz-Signature=')
      expect(calls.at(-1)?.method).toBe('DELETE')
      expect(
        calls.findIndex((call) => call.url.includes('threads_publish')),
      ).toBeLessThan(calls.length - 1)
    } finally {
      timer.mockRestore()
    }
  })

  test('checks immediately and backs off while media is processing', async () => {
    const delays: number[] = []
    const timer = accelerateTimers(delays)
    let checks = 0
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = input instanceof Request ? input.url : String(input)
      const method =
        input instanceof Request ? input.method : init?.method || 'GET'
      if (url.includes('r2.cloudflarestorage.com'))
        return new Response('', { status: 200 })
      if (url.includes('threads_publish')) return Response.json({ id: '900' })
      if (method === 'POST') return Response.json({ id: '456' })
      return Response.json({
        status: ++checks < 3 ? 'IN_PROGRESS' : 'FINISHED',
      })
    }) as typeof fetch
    try {
      await publishThreads(
        session,
        'Hello',
        [
          {
            filename: 'photo.jpg',
            mimeType: 'image/jpeg',
            bytes: new Uint8Array([1]),
          },
        ],
        storage,
      )
      expect(delays).toEqual([2000, 4000])
      expect(checks).toBe(3)
    } finally {
      timer.mockRestore()
    }
  })

  test('rejects attachments without storage before issuing requests', async () => {
    let called = false
    globalThis.fetch = (async () => {
      called = true
      throw new Error('unexpected request')
    }) as typeof fetch
    await expect(
      publishThreads(session, 'Hello', [
        {
          filename: 'a.png',
          mimeType: 'image/png',
          bytes: new Uint8Array([1]),
        },
      ]),
    ).rejects.toThrow('Connect temporary storage')
    expect(called).toBe(false)
  })

  test('reports uncertain publish outcome without deleting media', async () => {
    const timer = accelerateTimers()
    let deleted = false
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = input instanceof Request ? input.url : String(input)
      const method =
        input instanceof Request ? input.method : init?.method || 'GET'
      if (method === 'DELETE') deleted = true
      if (url.includes('r2.cloudflarestorage.com'))
        return new Response('', { status: 200 })
      if (url.includes('threads_publish')) throw new Error('network timeout')
      if (method === 'POST') return Response.json({ id: '456' })
      return Response.json({ status: 'FINISHED' })
    }) as typeof fetch
    try {
      await expect(
        publishThreads(
          session,
          'Hello',
          [
            {
              filename: 'photo.jpg',
              mimeType: 'image/jpeg',
              bytes: new Uint8Array([1]),
            },
          ],
          storage,
        ),
      ).rejects.toThrow('Check Threads before retrying')
      expect(deleted).toBe(false)
    } finally {
      timer.mockRestore()
    }
  })

  test('creates a carousel for multiple uploaded files', async () => {
    const timer = accelerateTimers()
    const forms: URLSearchParams[] = []
    let nextId = 100
    let deleted = 0
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = input instanceof Request ? input.url : String(input)
      const method =
        input instanceof Request ? input.method : init?.method || 'GET'
      if (url.includes('r2.cloudflarestorage.com')) {
        if (method === 'DELETE') deleted++
        return new Response('', { status: 200 })
      }
      if (url.includes('threads_publish')) return Response.json({ id: '900' })
      if (method === 'POST') {
        forms.push(new URLSearchParams(String(init?.body)))
        return Response.json({ id: String(nextId++) })
      }
      return Response.json({ status: 'FINISHED' })
    }) as typeof fetch
    try {
      await publishThreads(
        session,
        'Hello',
        [
          {
            filename: 'a.jpg',
            mimeType: 'image/jpeg',
            bytes: new Uint8Array([1]),
          },
          {
            filename: 'b.mp4',
            mimeType: 'video/mp4',
            bytes: new Uint8Array([2]),
          },
        ],
        storage,
      )
      expect(forms.map((form) => form.get('media_type'))).toEqual([
        'IMAGE',
        'VIDEO',
        'CAROUSEL',
      ])
      expect(forms[0]?.get('is_carousel_item')).toBe('true')
      expect(forms[1]?.get('video_url')).toContain('X-Amz-Signature=')
      expect(forms[2]?.get('children')).toBe('100,101')
      expect(deleted).toBe(2)
    } finally {
      timer.mockRestore()
    }
  })
})
