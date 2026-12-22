import {
  connectBuffer,
  disconnectBuffer,
  getStoredBufferConnection,
  submitBufferPost,
  type BufferConnection,
} from './buffer'
import { getStoredStorageConnection } from './object-storage'
import { readSecret, removeSecret, writeSecret } from './secret-storage'
import {
  connectThreadsToken,
  publishThreads,
  refreshThreadsToken,
  type ThreadsSession,
} from './threads-api'

export const THREADS_SESSION_KEY = 'localcrosspost.threads-session'

export type LocalThreadsConnection =
  | { mode: 'direct'; session: ThreadsSession }
  | { mode: 'buffer'; buffer: BufferConnection }

export const getLocalThreadsConnection = async (): Promise<
  LocalThreadsConnection | undefined
> => {
  const stored = await readSecret(THREADS_SESSION_KEY)
  const buffer = await getStoredBufferConnection('threads')
  if (stored && buffer)
    throw new Error(
      'Multiple Threads connections exist. Disconnect one before continuing.',
    )
  if (buffer) return { mode: 'buffer', buffer }
  if (!stored) return undefined
  const session = JSON.parse(stored) as Partial<ThreadsSession>
  if (
    typeof session.accessToken !== 'string' ||
    typeof session.userId !== 'string' ||
    typeof session.username !== 'string' ||
    typeof session.refreshedAt !== 'number'
  ) {
    throw new Error('The saved Threads connection is incomplete.')
  }
  return { mode: 'direct', session: session as ThreadsSession }
}

export const connectLocalThreads = async (
  mode: 'direct' | 'buffer',
  credential: string,
) => {
  if (await getLocalThreadsConnection())
    throw new Error('Disconnect Threads before connecting another method.')
  if (mode === 'buffer') {
    const buffer = await connectBuffer(credential, 'threads')
    return { mode, buffer } as const
  }
  const session = await connectThreadsToken(credential)
  await writeSecret(THREADS_SESSION_KEY, JSON.stringify(session))
  return { mode, session } as const
}

export const disconnectLocalThreads = async () => {
  const connection = await getLocalThreadsConnection()
  if (connection?.mode === 'buffer') await disconnectBuffer('threads')
  else await removeSecret(THREADS_SESSION_KEY)
}

export const postLocalThreads = async (
  content: string,
  media: Array<{ threads?: unknown }>,
) => {
  const connection = await getLocalThreadsConnection()
  if (!connection) throw new Error('Connect Threads before posting.')
  if (connection.mode === 'buffer') {
    return submitBufferPost({
      content,
      service: 'threads',
      media: media.map((item) => ({ x: item.threads })),
    })
  }
  const session = await refreshThreadsToken(connection.session)
  if (session !== connection.session)
    await writeSecret(THREADS_SESSION_KEY, JSON.stringify(session))
  const files = await Promise.all(
    media.map(async (item) => {
      if (!(item.threads instanceof File))
        throw new Error('Threads requires local media files.')
      return {
        filename: item.threads.name,
        mimeType: item.threads.type,
        bytes: new Uint8Array(await item.threads.arrayBuffer()),
      }
    }),
  )
  const storage = files.length ? await getStoredStorageConnection() : undefined
  return publishThreads(session, content, files, storage)
}
