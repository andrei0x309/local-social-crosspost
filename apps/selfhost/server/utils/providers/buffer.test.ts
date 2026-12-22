import { afterEach, describe, expect, test } from 'bun:test'
import { Buffer } from 'node:buffer'
import { sealSecret } from '../crypto'
import { postBufferWithMedia } from './buffer'

const originalFetch = globalThis.fetch
const originalKey = process.env.APP_ENCRYPTION_KEY

afterEach(() => {
  globalThis.fetch = originalFetch
  if (originalKey === undefined) delete process.env.APP_ENCRYPTION_KEY
  else process.env.APP_ENCRYPTION_KEY = originalKey
})

describe('Buffer server media', () => {
  test('uploads a video and attaches its asset to the X post', async () => {
    process.env.APP_ENCRYPTION_KEY = '01'.repeat(32)
    const calls: Array<{ url: string; init?: RequestInit }> = []
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input)
      calls.push({ url, init })
      const data = url.includes('uploads.buffer.com')
        ? { id: 'asset-id', type: 'video', status: 'ready' }
        : {
            data: {
              createPost: {
                __typename: 'PostActionSuccess',
                post: { id: 'post-id' },
              },
            },
          }
      return new Response(JSON.stringify(data), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }) as typeof fetch
    const result = await postBufferWithMedia(
      {
        id: 'connection',
        userId: 'user',
        platform: 'buffer',
        metadata: '{}',
        updatedAt: '',
        encryptedSecret: sealSecret({
          apiKey: 'test-token',
          selectedChannelId: 'channel',
          channels: [{ id: 'channel', organizationId: 'organization' }],
          channelsCachedAt: 1,
        }),
      },
      'Video post',
      [
        {
          filename: 'clip.mp4',
          mimeType: 'video/mp4',
          data: Buffer.from([1, 2, 3]),
        },
      ],
    )
    expect(result.id).toBe('post-id')
    expect(new Headers(calls[0]?.init?.headers).get('Upload-Length')).toBe('3')
    expect(Array.from(calls[0]?.init?.body as Uint8Array)).toEqual([1, 2, 3])
    const request = JSON.parse(String(calls[1]?.init?.body)) as {
      variables: { input: { assets: unknown[] } }
    }
    expect(request.variables.input.assets).toEqual([
      { video: { id: 'asset-id' } },
    ])
  })
})
