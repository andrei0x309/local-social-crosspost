import { afterEach, expect, test } from 'bun:test'
import {
  connectFarcasterToken,
  createFarcasterAuthRequest,
  exchangeFarcasterSignature,
  farcasterAuthMessage,
  publishFarcaster,
} from './farcaster-api'

const originalFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = originalFetch
})

test('exchanges a wallet signature and validates the resulting account', async () => {
  const request = createFarcasterAuthRequest()
  const calls: string[] = []
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push(url)
    if (url.endsWith('/onboarding-state')) {
      expect(new Headers(init?.headers).get('authorization')).toStartWith(
        'Bearer eip191:',
      )
      expect(JSON.parse(String(init?.body)).authRequest).toEqual(request)
      return Response.json({
        result: {
          token: { secret: 'token', expiresAt: request.params.expiresAt },
        },
      })
    }
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer token')
    return Response.json({ result: { user: { fid: 42, username: 'alice' } } })
  }) as typeof fetch
  expect(farcasterAuthMessage(request)).toBe(
    JSON.stringify({
      method: 'generateToken',
      params: {
        expiresAt: request.params.expiresAt,
        handoff: 'mobile_qr',
        nonce: request.params.nonce,
        timestamp: request.params.timestamp,
      },
    }),
  )
  const connection = await exchangeFarcasterSignature(
    request,
    `0x${'ab'.repeat(65)}`,
  )
  expect(connection).toMatchObject({
    fid: 42,
    username: 'alice',
    token: 'token',
  })
  expect(calls).toHaveLength(2)
  await expect(
    exchangeFarcasterSignature(
      { ...request, params: { ...request.params, nonce: 'bad' } },
      `0x${'ab'.repeat(65)}`,
    ),
  ).rejects.toThrow('Invalid')
})

test('reports an invalid token on Farcaster authentication errors', async () => {
  globalThis.fetch = (async () =>
    Response.json({ message: 'Bad request' }, { status: 400 })) as typeof fetch
  await expect(connectFarcasterToken('wrong')).rejects.toThrow(
    'Invalid or expired Farcaster token (HTTP 400)',
  )
  globalThis.fetch = (async () =>
    Response.json(
      { message: 'Service unavailable' },
      { status: 503 },
    )) as typeof fetch
  await expect(connectFarcasterToken('token')).rejects.toThrow(
    'Service unavailable',
  )
})

test('uploads an image before publishing without forwarding the token to the upload host', async () => {
  let castBody: { text: string; embeds: string[] } | undefined
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.endsWith('/me'))
      return Response.json({ result: { user: { fid: 42, username: 'alice' } } })
    if (url.endsWith('/generate-image-upload-url'))
      return Response.json({
        result: {
          url: 'https://upload.imagedelivery.net/test',
          optimisticImageId: 'image-id',
        },
      })
    if (url.startsWith('https://upload.imagedelivery.net/')) {
      expect(new Headers(init?.headers).has('authorization')).toBe(false)
      expect(init?.body).toBeInstanceOf(FormData)
      return new Response('', { status: 200 })
    }
    castBody = JSON.parse(String(init?.body))
    return Response.json({ result: { cast: { hash: '0x1234' } } })
  }) as typeof fetch
  const connection = await connectFarcasterToken('token')
  const result = await publishFarcaster(connection, 'Hello', [
    new File(['image'], 'a.png', { type: 'image/png' }),
  ])
  expect(result.hash).toBe('0x1234')
  expect(castBody?.embeds).toEqual([
    'https://imagedelivery.net/BXluQx4ige9GuW0Ia56BHw/image-id/original',
  ])
})

test('rejects untrusted upload URLs and reports uncertain cast results', async () => {
  const connection = { token: 'token', fid: 42, username: 'alice' }
  globalThis.fetch = (async () =>
    Response.json({
      result: {
        url: 'https://example.com/upload',
        optimisticImageId: 'image-id',
      },
    })) as typeof fetch
  await expect(
    publishFarcaster(connection, 'Hello', [
      new File(['image'], 'a.png', { type: 'image/png' }),
    ]),
  ).rejects.toThrow('unsupported media upload host')
  globalThis.fetch = (async () => {
    throw new Error('timeout')
  }) as typeof fetch
  await expect(publishFarcaster(connection, 'Hello', [])).rejects.toThrow(
    'Check your profile before retrying',
  )
  await expect(
    publishFarcaster(connection, 'é'.repeat(513), []),
  ).rejects.toThrow('1024 UTF-8 bytes')
})

test('uploads a video using tus and embeds the returned source URL', async () => {
  const calls: string[] = []
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = init?.method || 'GET'
    calls.push(`${method} ${url}`)
    if (url.endsWith('/prepare-video-upload')) {
      return Response.json({
        result: {
          videoId: 'video-id',
          uploadUrl: 'https://upload.videodelivery.net/upload',
        },
      })
    }
    if (url === 'https://upload.videodelivery.net/upload') {
      expect(new Headers(init?.headers).get('upload-length')).toBe('5')
      return new Response(null, {
        status: 201,
        headers: { Location: '/files/123' },
      })
    }
    if (url === 'https://upload.videodelivery.net/files/123') {
      expect(method).toBe('PATCH')
      expect(new Headers(init?.headers).get('upload-offset')).toBe('0')
      return new Response(null, {
        status: 204,
        headers: { 'Upload-Offset': '5' },
      })
    }
    if (url.includes('/uploaded-video?')) {
      return Response.json({
        result: {
          video: {
            state: 'ready',
            embed: { sourceUrl: 'https://video.example/source' },
          },
        },
      })
    }
    expect(JSON.parse(String(init?.body)).embeds).toEqual([
      'https://video.example/source',
    ])
    return Response.json({ result: { cast: { hash: '0x1234' } } })
  }) as typeof fetch
  await publishFarcaster(
    { token: 'token', fid: 42, username: 'alice' },
    'Hello',
    [new File(['video'], 'a.mp4', { type: 'video/mp4' })],
  )
  expect(calls).toHaveLength(5)
})

test('uploads a video through the Farcaster stream host without forwarding the token', async () => {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.endsWith('/prepare-video-upload')) {
      return Response.json({
        result: {
          videoId: 'video-id',
          uploadUrl:
            'https://stream.farcaster.xyz/v1/upload-video-with-tus?videoId=video-id',
          headers: {},
          metadata: {},
        },
      })
    }
    if (url.startsWith('https://stream.farcaster.xyz/')) {
      expect(new Headers(init?.headers).has('authorization')).toBe(false)
      if (init?.method === 'POST')
        return new Response(null, {
          status: 201,
          headers: { Location: '/v1/upload-video-with-tus/session' },
        })
      return new Response(null, {
        status: 204,
        headers: { 'Upload-Offset': '5' },
      })
    }
    if (url.includes('/uploaded-video?'))
      return Response.json({
        result: {
          video: {
            state: 'ready',
            embed: { sourceUrl: 'https://video.example/source' },
          },
        },
      })
    return Response.json({ result: { cast: { hash: '0x1234' } } })
  }) as typeof fetch
  await expect(
    publishFarcaster({ token: 'token', fid: 42, username: 'alice' }, 'Hello', [
      new File(['video'], 'a.mp4', { type: 'video/mp4' }),
    ]),
  ).resolves.toEqual({ hash: '0x1234' })
})
