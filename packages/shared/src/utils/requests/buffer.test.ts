import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { Capacitor } from '@capacitor/core'
import { submitBufferPost } from './buffer'

const storageDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  'localStorage',
)
const readerDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  'FileReader',
)

afterEach(() => {
  if (storageDescriptor)
    Object.defineProperty(globalThis, 'localStorage', storageDescriptor)
  else Reflect.deleteProperty(globalThis, 'localStorage')
  if (readerDescriptor)
    Object.defineProperty(globalThis, 'FileReader', readerDescriptor)
  else Reflect.deleteProperty(globalThis, 'FileReader')
})

describe('Buffer Android media', () => {
  test('uploads a video and attaches the returned video asset to the post', async () => {
    const values: Record<string, string> = {
      'cap_sec_localcrosspost.buffer-connection': btoa(
        JSON.stringify(
          JSON.stringify({
            apiKey: 'test-token',
            selectedChannelId: 'channel',
            channels: [{ id: 'channel', organizationId: 'organization' }],
            channelsCachedAt: 1,
          }),
        ),
      ),
    }
    Object.defineProperties(values, {
      getItem: { value: (key: string) => values[key] ?? null },
      setItem: {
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
    Object.defineProperty(globalThis, 'FileReader', {
      configurable: true,
      value: class {
        result = 'data:video/mp4;base64,AQID'
        onload?: () => void
        readAsDataURL() {
          this.onload?.()
        }
      },
    })
    const native = spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true)
    const platform = spyOn(Capacitor, 'getPlatform').mockReturnValue('android')
    const calls: Array<{ url: string; init?: RequestInit }> = []
    const originalFetch = globalThis.fetch
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input)
      calls.push({ url, init })
      const body = url.includes('uploads.buffer.com')
        ? { id: 'asset-id', type: 'video', status: 'ready' }
        : {
            data: {
              createPost: {
                __typename: 'PostActionSuccess',
                post: { id: 'post-id' },
              },
            },
          }
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }) as typeof fetch
    try {
      const result = await submitBufferPost({
        content: 'Video post',
        media: [
          {
            x: new File([new Uint8Array([1, 2, 3])], 'clip.mp4', {
              type: 'video/mp4',
            }),
          },
        ],
      })
      expect(result.id).toBe('post-id')
      expect(calls[0]?.init?.body).toBe('AQID')
      expect(new Headers(calls[0]?.init?.headers).get('Upload-Length')).toBe(
        '3',
      )
      const request = JSON.parse(String(calls[1]?.init?.body)) as {
        variables: { input: { assets: unknown[] } }
      }
      expect(request.variables.input.assets).toEqual([
        { video: { id: 'asset-id' } },
      ])
    } finally {
      globalThis.fetch = originalFetch
      native.mockRestore()
      platform.mockRestore()
    }
  })
})
