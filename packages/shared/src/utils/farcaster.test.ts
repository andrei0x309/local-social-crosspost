import { expect, test } from 'bun:test'
import { FCSendCast, getFidByToken } from './farcaster'

test('returns the Farcaster FID or false for an unsuccessful response', async () => {
  const originalFetch = globalThis.fetch
  try {
    Reflect.set(globalThis, 'fetch', async () =>
      Response.json({ result: { user: { fid: 123 } } }),
    )
    expect(await getFidByToken('token', 'https://example.test')).toBe(123)
    Reflect.set(
      globalThis,
      'fetch',
      async () => new Response(null, { status: 401 }),
    )
    expect(await getFidByToken('token', 'https://example.test')).toBe(false)
  } finally {
    Reflect.set(globalThis, 'fetch', originalFetch)
  }
})

test('sends reply details and returns HTTP errors to the caller', async () => {
  const originalFetch = globalThis.fetch
  let body: unknown
  try {
    Reflect.set(
      globalThis,
      'fetch',
      async (_url: string, options: RequestInit) => {
        body = JSON.parse(String(options.body))
        return new Response('unavailable', { status: 503 })
      },
    )
    expect(
      await FCSendCast('token', 'hello', 'https://example.test', {
        fid: '1',
        hash: '0x123',
      }),
    ).toEqual({ error: true, message: 'Error sending cast: unavailable' })
    expect(body).toEqual({ text: 'hello', parent: { fid: '1', hash: '0x123' } })
    expect(await FCSendCast('token', '')).toEqual({
      error: true,
      message: 'Cast cannot be empty',
    })
  } finally {
    Reflect.set(globalThis, 'fetch', originalFetch)
  }
})
