import { afterEach, expect, test } from 'bun:test'
import {
  connectBuffer,
  getStoredBufferConnection,
  selectBufferChannel,
  submitBufferPost,
} from './buffer'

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

test('caches a Threads channel separately from X', async () => {
  const values: Record<string, string> = {}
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
  let requests = 0
  let postedChannel = ''
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    requests++
    const body = JSON.parse(String(init?.body)) as { query: string }
    if (body.query.includes('CreateBufferPost')) {
      const request = JSON.parse(String(init?.body)) as {
        variables: { input: { channelId: string } }
      }
      postedChannel = request.variables.input.channelId
      return Response.json({
        data: {
          createPost: {
            __typename: 'PostActionSuccess',
            post: { id: 'post-id' },
          },
        },
      })
    }
    return Response.json(
      body.query.includes('BufferOrganizations')
        ? { data: { account: { organizations: [{ id: 'org' }] } } }
        : {
            data: {
              organization0: [
                {
                  id: 'x1',
                  name: 'X',
                  service: 'twitter',
                  isDisconnected: false,
                  isLocked: false,
                },
                {
                  id: 't1',
                  name: 'Threads',
                  service: 'threads',
                  isDisconnected: false,
                  isLocked: false,
                },
                {
                  id: 't2',
                  name: 'Threads 2',
                  service: 'threads',
                  isDisconnected: false,
                  isLocked: false,
                },
              ],
            },
          },
    )
  }) as typeof fetch
  const x = await connectBuffer('token')
  const threads = await connectBuffer('token', 'threads')
  expect(x.selectedChannelId).toBe('x1')
  expect(threads.channels.map(({ id }) => id)).toEqual(['t1', 't2'])
  expect(requests).toBe(4)
  await connectBuffer('token', 'threads')
  await selectBufferChannel('t2', 'threads')
  expect(requests).toBe(4)
  expect((await getStoredBufferConnection())?.selectedChannelId).toBe('x1')
  expect((await getStoredBufferConnection('threads'))?.selectedChannelId).toBe(
    't2',
  )
  expect(
    await submitBufferPost({ content: 'Hello', service: 'threads' }),
  ).toEqual({ id: 'post-id' })
  expect(postedChannel).toBe('t2')
})
