import { Capacitor, CapacitorHttp } from '@capacitor/core'
import {
  beginMastodonOAuth,
  connectMastodonToken,
  finishMastodonOAuth,
  mastodonInstance,
  publishMastodon,
  type MastodonConnection,
  type MastodonOAuth,
  type MastodonRequest,
} from './mastodon-api'
import { readSecret, removeSecret, writeSecret } from './secret-storage'

export const MASTODON_KEY = 'localcrosspost.mastodon'

const request: MastodonRequest = async ({ url, method, token, body, file }) => {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  let status: number
  let data: unknown
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
    let content: unknown = body
    if (file) {
      let binary = ''
      for (let offset = 0; offset < file.bytes.length; offset += 32768) {
        binary += String.fromCharCode(
          ...file.bytes.subarray(offset, offset + 32768),
        )
      }
      content = [
        {
          type: 'base64File',
          key: 'file',
          value: btoa(binary),
          fileName: file.name,
          contentType: file.type,
        },
      ]
      headers['Content-Type'] = 'multipart/form-data'
    } else if (body) headers['Content-Type'] = 'application/json'
    const response = await CapacitorHttp.request({
      url,
      method,
      headers,
      ...(content === undefined ? {} : { data: content }),
      ...(file ? { dataType: 'formData' as const } : {}),
      disableRedirects: true,
    })
    status = response.status
    data = response.data
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data)
      } catch {
        throw new Error(`Mastodon returned an unreadable response (${status}).`)
      }
    }
  } else {
    let content: BodyInit | undefined
    if (file) {
      const form = new FormData()
      form.append(
        'file',
        new File([new Uint8Array(file.bytes)], file.name, { type: file.type }),
      )
      content = form
    } else if (body) {
      headers['Content-Type'] = 'application/json'
      content = JSON.stringify(body)
    }
    const response = await fetch(url, {
      method,
      headers,
      body: content,
      redirect: 'error',
    })
    status = response.status
    try {
      data = await response.json()
    } catch {
      throw new Error(`Mastodon returned an unreadable response (${status}).`)
    }
  }
  if (status < 200 || status >= 300) {
    const message =
      data &&
      typeof data === 'object' &&
      'error' in data &&
      typeof data.error === 'string'
        ? data.error
        : `Request failed (${status}).`
    throw new Error(`Mastodon: ${message}`)
  }
  return data
}

export const getLocalMastodon = async (): Promise<
  MastodonConnection | undefined
> => {
  const stored = await readSecret(MASTODON_KEY)
  if (!stored) return undefined
  const value: unknown = JSON.parse(stored)
  if (
    !value ||
    typeof value !== 'object' ||
    !('instance' in value) ||
    typeof value.instance !== 'string' ||
    !('accessToken' in value) ||
    typeof value.accessToken !== 'string' ||
    !value.accessToken ||
    !('username' in value) ||
    typeof value.username !== 'string' ||
    !/^[a-z0-9_]+$/i.test(value.username)
  ) {
    throw new Error('The saved Mastodon connection is incomplete.')
  }
  const instance = mastodonInstance(value.instance)
  return {
    instance,
    accessToken: value.accessToken,
    username: value.username,
    profileUrl: `${instance}/@${value.username}`,
  }
}

export const startLocalMastodonOAuth = (instance: string) =>
  beginMastodonOAuth(instance, request)
export const connectLocalMastodonToken = async (
  instance: string,
  token: string,
) => {
  const connection = await connectMastodonToken(instance, token, request)
  await writeSecret(MASTODON_KEY, JSON.stringify(connection))
  return connection
}
export const finishLocalMastodonOAuth = async (
  pending: MastodonOAuth,
  code: string,
) => {
  const connection = await finishMastodonOAuth(pending, code, request)
  await writeSecret(MASTODON_KEY, JSON.stringify(connection))
  return connection
}
export const disconnectLocalMastodon = () => removeSecret(MASTODON_KEY)
export const postLocalMastodon = async (
  text: string,
  media: Array<{ mastodon?: unknown }>,
) => {
  const connection = await getLocalMastodon()
  if (!connection) throw new Error('Connect Mastodon before posting.')
  const files = await Promise.all(
    media.map(async ({ mastodon }) => {
      if (!(mastodon instanceof File))
        throw new Error('Mastodon requires local media files.')
      if (mastodon.size > 40 * 1024 * 1024)
        throw new Error('Mastodon attachments must be 40 MB or smaller.')
      return {
        name: mastodon.name,
        type: mastodon.type,
        bytes: new Uint8Array(await mastodon.arrayBuffer()),
      }
    }),
  )
  return publishMastodon(connection, text, files, request)
}
