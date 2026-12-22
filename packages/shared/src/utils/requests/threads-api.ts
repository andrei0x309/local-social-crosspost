import { Capacitor, CapacitorHttp } from '@capacitor/core'
import {
  deleteStorageObject,
  uploadStorageObject,
  type StorageConnection,
} from './object-storage'

const BASE = 'https://graph.threads.com'
const API = `${BASE}/v1.0`

export interface ThreadsSession {
  accessToken: string
  userId: string
  username: string
  refreshedAt: number
}

export interface ThreadsMedia {
  filename: string
  mimeType: string
  bytes: Uint8Array
}

const request = async <T>(
  url: string,
  token: string,
  parameters?: Record<string, string>,
  signal?: AbortSignal,
): Promise<T> => {
  const body = parameters
    ? new URLSearchParams(parameters).toString()
    : undefined
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
  if (body !== undefined)
    headers['Content-Type'] = 'application/x-www-form-urlencoded'
  let status: number
  let data: unknown
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
    const response = await CapacitorHttp.request({
      url,
      method: body === undefined ? 'GET' : 'POST',
      headers,
      ...(body === undefined ? {} : { data: body }),
      disableRedirects: true,
    })
    status = response.status
    data = response.data
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data)
      } catch {
        throw new Error(`Threads returned an unreadable response (${status}).`)
      }
    }
  } else {
    const response = await fetch(url, {
      method: body === undefined ? 'GET' : 'POST',
      headers,
      body,
      redirect: 'error',
      signal,
    })
    status = response.status
    try {
      data = await response.json()
    } catch {
      throw new Error(`Threads returned an unreadable response (${status}).`)
    }
  }
  if (status < 200 || status >= 300 || !data || typeof data !== 'object') {
    const error =
      data && typeof data === 'object' && 'error' in data
        ? data.error
        : undefined
    const message =
      error &&
      typeof error === 'object' &&
      'message' in error &&
      typeof error.message === 'string'
        ? error.message
        : `Request failed (${status}).`
    throw new Error(`Threads: ${message}`)
  }
  return data as T
}

export const connectThreadsToken = async (
  token: string,
): Promise<ThreadsSession> => {
  const accessToken = token.trim()
  if (!accessToken)
    throw new Error('Enter a long-lived Threads tester access token.')
  const profile = await request<{ id?: string; username?: string }>(
    `${API}/me?fields=id,username`,
    accessToken,
  )
  if (!profile.id || !profile.username || !/^\d+$/.test(profile.id))
    throw new Error('Threads did not return a valid profile.')
  return {
    accessToken,
    userId: profile.id,
    username: profile.username,
    refreshedAt: Date.now(),
  }
}

export const refreshThreadsToken = async (
  session: ThreadsSession,
  signal?: AbortSignal,
): Promise<ThreadsSession> => {
  if (Date.now() - session.refreshedAt < 25 * 60 * 60 * 1000) return session
  const query = new URLSearchParams({
    grant_type: 'th_refresh_token',
    access_token: session.accessToken,
  })
  const result = await request<{ access_token?: string }>(
    `${BASE}/refresh_access_token?${query}`,
    session.accessToken,
    undefined,
    signal,
  )
  if (!result.access_token)
    throw new Error(
      'Threads did not return a refreshed token. Generate a new tester token and reconnect.',
    )
  return {
    ...session,
    accessToken: result.access_token,
    refreshedAt: Date.now(),
  }
}

const container = async (
  session: ThreadsSession,
  fields: Record<string, string>,
) => {
  const result = await request<{ id?: string }>(
    `${API}/${session.userId}/threads`,
    session.accessToken,
    fields,
  )
  if (!result.id || !/^\d+$/.test(result.id))
    throw new Error('Threads did not return a valid container ID.')
  return result.id
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const waitForContainer = async (session: ThreadsSession, id: string) => {
  const delays = [
    0,
    2_000,
    4_000,
    8_000,
    15_000,
    ...Array<number>(8).fill(30_000),
  ]
  for (const delay of delays) {
    if (delay) await wait(delay)
    const result = await request<{ status?: string; error_message?: string }>(
      `${API}/${id}?fields=status,error_message`,
      session.accessToken,
    )
    if (result.status === 'FINISHED' || result.status === 'PUBLISHED') return
    if (result.status !== 'IN_PROGRESS')
      throw new Error(
        `Threads container ${id}: ${result.error_message || result.status || 'unknown status'}.`,
      )
  }
  throw new Error(
    `Threads container ${id} is still processing. Check Threads before retrying.`,
  )
}

export const publishThreads = async (
  session: ThreadsSession,
  text: string,
  media: ThreadsMedia[],
  storage?: StorageConnection,
): Promise<{ id: string; warning?: string }> => {
  if (!text.trim() || Array.from(text).length > 500)
    throw new Error('Threads posts must contain between 1 and 500 characters.')
  if (media.length > 10) throw new Error('Attach at most 10 files.')
  if (media.length && !storage)
    throw new Error(
      'Connect temporary storage before attaching media to Threads.',
    )
  for (const file of media) {
    const image = ['image/jpeg', 'image/png'].includes(file.mimeType)
    const video = ['video/mp4', 'video/quicktime'].includes(file.mimeType)
    if (!image && !video)
      throw new Error('Threads supports JPEG, PNG, MP4 and MOV attachments.')
    if (
      !file.bytes.length ||
      file.bytes.length > (image ? 8 : 100) * 1024 * 1024
    ) {
      throw new Error(
        `${file.filename} exceeds the supported ${image ? 8 : 100} MB limit or is empty.`,
      )
    }
  }
  const uploaded: Array<{ key: string; url: string; type: 'IMAGE' | 'VIDEO' }> =
    []
  for (const file of media) {
    if (!storage)
      throw new Error(
        'Connect temporary storage before attaching media to Threads.',
      )
    const object = await uploadStorageObject(
      storage,
      file.bytes,
      file.mimeType,
      file.filename,
    )
    uploaded.push({
      ...object,
      type: file.mimeType.startsWith('image/') ? 'IMAGE' : 'VIDEO',
    })
  }
  const ids: string[] = []
  for (const item of uploaded) {
    ids.push(
      await container(session, {
        media_type: item.type,
        [item.type === 'IMAGE' ? 'image_url' : 'video_url']: item.url,
        ...(uploaded.length > 1 ? { is_carousel_item: 'true' } : { text }),
      }),
    )
  }
  await Promise.all(ids.map((id) => waitForContainer(session, id)))
  const onlyId = ids[0]
  if (uploaded.length === 1 && !onlyId)
    throw new Error('Threads did not return a container ID.')
  const id =
    uploaded.length === 0
      ? await container(session, { media_type: 'TEXT', text })
      : uploaded.length === 1 && onlyId
        ? onlyId
        : await container(session, {
            media_type: 'CAROUSEL',
            children: ids.join(','),
            text,
          })
  if (uploaded.length !== 1) await waitForContainer(session, id)
  let result: { id?: string }
  try {
    result = await request<{ id?: string }>(
      `${API}/${session.userId}/threads_publish`,
      session.accessToken,
      { creation_id: id },
    )
  } catch (error) {
    throw new Error(
      `Could not confirm publication of Threads container ${id}. Check Threads before retrying. ${error instanceof Error ? error.message : ''}`,
    )
  }
  if (!result.id)
    throw new Error(
      `Threads did not confirm publishing container ${id}. Check Threads before retrying.`,
    )
  const errors: string[] = []
  for (const item of uploaded) {
    if (!storage)
      throw new Error('Temporary storage is unavailable for cleanup.')
    try {
      await deleteStorageObject(storage, item.key)
    } catch (error) {
      errors.push(
        error instanceof Error ? error.message : 'Storage cleanup failed.',
      )
    }
  }
  return {
    id: result.id,
    ...(errors.length
      ? {
          warning: `Post published, but temporary file cleanup failed: ${errors.join('; ')}`,
        }
      : {}),
  }
}
