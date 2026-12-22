import { afterAll, beforeEach, expect, mock, test } from 'bun:test'
import { ref } from 'vue'

const editProfile = mock(async () => undefined)
mock.module('./requests/accounts', () => ({ editProfile }))
mock.module('./time', () => ({ wait: async () => undefined }))
mock.module('./evmTxs', () => ({
  web3Libs: () => ({}),
  getConfig: async () => ({
    wagmiConfig: {},
    wgamiC: {
      signMessage: async () => 'signature',
      disconnect: async () => undefined,
    },
  }),
  prepareForTransaction: async () => ({
    wgamiCore: { getConnection: () => ({ address: '0x123' }) },
    wgConfig: { wagmiConfig: {} },
  }),
}))

const { onSignup } = await import('./login-signup')
const originalFetch = globalThis.fetch
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')

beforeEach(() => {
  Reflect.set(globalThis, 'window', {
    location: { hostname: 'localhost', protocol: 'http:' },
    setInterval,
  })
})

afterAll(() => {
  Reflect.set(globalThis, 'fetch', originalFetch)
  if (originalWindow) {
    Object.defineProperty(globalThis, 'window', originalWindow)
  } else {
    Reflect.deleteProperty(globalThis, 'window')
  }
  mock.restore()
})

test('signup handles a failed account creation without throwing', async () => {
  Reflect.set(globalThis, 'fetch', async (input: string) => {
    if (input.includes('/accounts/eth?'))
      return new Response('', { status: 404 })
    if (input.includes('/v1/eth/challenge?'))
      return Response.json({ data: 'challenge' })
    if (input.includes('/accounts/sign-up'))
      return new Response('failed', { status: 400 })
    return new Response(null, { status: 200 })
  })
  const alerts: string[] = []
  const result = await onSignup({
    username: 'test',
    loadState: () => undefined,
    setAlert: ({ message }) => alerts.push(message),
    timeout: ref(1),
  })
  expect(result).toBeUndefined()
  expect(alerts).toEqual(['User registration failed: failed'])
})

test('signup uses the created account token when updating the profile', async () => {
  Reflect.set(globalThis, 'fetch', async (input: string) => {
    if (input.includes('/accounts/eth?'))
      return new Response('', { status: 404 })
    if (input.includes('/v1/eth/challenge?'))
      return Response.json({ data: 'challenge' })
    if (input.includes('/accounts/sign-up')) {
      return Response.json([
        { accountId: 'id', jwt: 'token', username: 'test' },
      ])
    }
    return new Response(null, { status: 200 })
  })
  const result = await onSignup({
    username: 'test',
    bio: 'bio',
    loadState: null,
    setAlert: null,
    timeout: ref(1),
  })
  expect(result?.authToken).toBe('token')
  expect(editProfile).toHaveBeenCalledWith(
    expect.objectContaining({ authToken: 'token', bio: 'bio' }),
  )
})
