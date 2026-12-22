import { afterEach, describe, expect, test } from 'bun:test'
import {
  deleteStorageObject,
  testStorageConnection,
  uploadStorageObject,
  validateStorageConnection,
  type StorageConnection,
} from './object-storage'

const connection: StorageConnection = {
  provider: 'r2',
  endpoint: 'https://test.r2.cloudflarestorage.com',
  region: 'auto',
  bucket: 'media',
  accessKeyId: 'test-key',
  secretAccessKey: 'test-secret',
}
const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
})

describe('S3-compatible temporary storage', () => {
  test('rejects endpoints outside the selected provider', () => {
    expect(() =>
      validateStorageConnection({
        ...connection,
        endpoint: 'https://localhost',
      }),
    ).toThrow()
    expect(() =>
      validateStorageConnection({
        ...connection,
        endpoint: 'https://s3.us-east-1.amazonaws.com',
      }),
    ).toThrow()
  })

  test('signs uploads and produces an expiring GET URL', async () => {
    const requests: Request[] = []
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      requests.push(input as Request)
      return new Response(null, { status: 200 })
    }) as typeof fetch
    const result = await uploadStorageObject(
      connection,
      new Uint8Array([1, 2, 3]),
      'video/mp4',
      'clip.mp4',
    )
    expect(result.key).toMatch(/^localcrosspost\/[a-f0-9-]+\.mp4$/)
    expect(requests[0]?.method).toBe('PUT')
    expect(requests[0]?.headers.get('authorization')).toContain(
      'AWS4-HMAC-SHA256',
    )
    expect(new URL(result.url).searchParams.get('X-Amz-Expires')).toBe('86400')
    expect(new URL(result.url).searchParams.get('X-Amz-Signature')).toBeTruthy()
    await deleteStorageObject(connection, result.key)
    expect(requests[1]?.method).toBe('DELETE')
  })

  test('tests connections with a scoped object and reports failed cleanup', async () => {
    const methods: string[] = []
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const method = input instanceof Request ? input.method : 'GET'
      methods.push(method)
      return new Response(null, { status: method === 'DELETE' ? 403 : 200 })
    }) as typeof fetch
    await expect(testStorageConnection(connection)).rejects.toThrow(
      'Storage DELETE failed (403)',
    )
    expect(methods).toEqual(['PUT', 'GET', 'DELETE'])
    await expect(deleteStorageObject(connection, 'other/file')).rejects.toThrow(
      'outside the LocalCrosspost prefix',
    )
  })
})
