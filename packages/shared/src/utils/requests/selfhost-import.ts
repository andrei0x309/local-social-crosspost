import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { LOCAL_ACCOUNTS_KEY } from './bsky'
import { BUFFER_CONNECTION_KEY, BUFFER_THREADS_CONNECTION_KEY } from './buffer'
import { FARCASTER_KEY } from './local-farcaster'
import { LENS_AUTH_SESSION_KEY } from './local-posting-storage'
import { MASTODON_KEY } from './local-mastodon'
import { mastodonInstance } from './mastodon-api'
import { THREADS_SESSION_KEY } from './local-threads'
import {
  STORAGE_KEY,
  validateStorageConnection,
  type StorageConnection,
} from './object-storage'
import { readSecret, removeSecret, writeSecret } from './secret-storage'

type RecordValue = Record<string, unknown>
type Change = { key: string; value?: string }
const isRecord = (value: unknown): value is RecordValue =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const strings = (value: RecordValue, keys: string[]) =>
  keys.every(
    (key) =>
      typeof value[key] === 'string' && (value[key] as string).length > 0,
  )

const validBuffer = (value: RecordValue) =>
  strings(value, ['apiKey', 'selectedChannelId']) &&
  typeof value.channelsCachedAt === 'number' &&
  Number.isFinite(value.channelsCachedAt) &&
  Array.isArray(value.channels) &&
  value.channels.every(
    (channel: unknown) =>
      isRecord(channel) && strings(channel, ['id', 'name', 'organizationId']),
  ) &&
  value.channels.some(
    (channel: RecordValue) => channel.id === value.selectedChannelId,
  )

export const planSelfhostImport = (data: unknown): Change[] => {
  if (
    !isRecord(data) ||
    data.version !== 1 ||
    !Array.isArray(data.connections)
  ) {
    throw new Error('The instance returned an unsupported import response.')
  }
  const changes: Change[] = []
  const seen = new Set<string>()
  for (const entry of data.connections) {
    if (
      !isRecord(entry) ||
      typeof entry.platform !== 'string' ||
      seen.has(entry.platform) ||
      !isRecord(entry.secret)
    ) {
      throw new Error('The instance returned invalid or duplicate connections.')
    }
    seen.add(entry.platform)
    const secret = entry.secret
    let key: string
    let value: unknown = secret
    switch (entry.platform) {
      case 'bsky':
        if (!strings(secret, ['did', 'handle', 'accessJwt', 'refreshJwt']))
          throw new Error('The imported Bluesky connection is incomplete.')
        key = LOCAL_ACCOUNTS_KEY
        value = { bsky: secret }
        break
      case 'lens':
        if (
          !strings(secret, [
            'accountAddress',
            'walletAddress',
            'accessToken',
            'refreshToken',
          ])
        )
          throw new Error('The imported Lens connection is incomplete.')
        key = LENS_AUTH_SESSION_KEY
        break
      case 'buffer':
        if (!validBuffer(secret))
          throw new Error('The imported X connection is incomplete.')
        key = BUFFER_CONNECTION_KEY
        break
      case 'threads':
        if (entry.mode === 'buffer' && validBuffer(secret)) {
          key = BUFFER_THREADS_CONNECTION_KEY
          changes.push({ key: THREADS_SESSION_KEY })
        } else if (
          entry.mode === 'direct' &&
          strings(secret, ['accessToken', 'userId', 'username']) &&
          typeof secret.refreshedAt === 'number' &&
          Number.isFinite(secret.refreshedAt)
        ) {
          key = THREADS_SESSION_KEY
          changes.push({ key: BUFFER_THREADS_CONNECTION_KEY })
        } else throw new Error('The imported Threads connection is incomplete.')
        break
      case 'farcaster':
        if (
          !strings(secret, ['token', 'username']) ||
          typeof secret.fid !== 'number' ||
          !Number.isSafeInteger(secret.fid) ||
          secret.fid <= 0
        )
          throw new Error('The imported Farcaster connection is incomplete.')
        key = FARCASTER_KEY
        break
      case 'mastodon':
        if (
          !strings(secret, ['instance', 'accessToken', 'username']) ||
          typeof secret.instance !== 'string' ||
          typeof secret.username !== 'string' ||
          !/^[a-z0-9_]+$/i.test(secret.username)
        ) {
          throw new Error('The imported Mastodon connection is incomplete.')
        }
        value = {
          ...secret,
          instance: mastodonInstance(secret.instance),
          profileUrl: `${mastodonInstance(secret.instance)}/@${secret.username}`,
        }
        key = MASTODON_KEY
        break
      case 'storage': {
        if (
          (secret.provider !== 's3' &&
            secret.provider !== 'r2' &&
            secret.provider !== 'tigris' &&
            secret.provider !== 'oci') ||
          typeof secret.endpoint !== 'string' ||
          typeof secret.region !== 'string' ||
          typeof secret.bucket !== 'string' ||
          typeof secret.accessKeyId !== 'string' ||
          typeof secret.secretAccessKey !== 'string'
        )
          throw new Error('The imported storage connection is incomplete.')
        const storage: StorageConnection = {
          provider: secret.provider,
          endpoint: secret.endpoint,
          region: secret.region,
          bucket: secret.bucket,
          accessKeyId: secret.accessKeyId,
          secretAccessKey: secret.secretAccessKey,
        }
        validateStorageConnection(storage)
        key = STORAGE_KEY
        value = storage
        break
      }
      default:
        throw new Error('The instance returned an unsupported connection.')
    }
    changes.push({ key, value: JSON.stringify(value) })
  }
  return changes
}

export const selfhostImportUrl = (instance: string) => {
  let url: URL
  try {
    url = new URL(instance.trim())
  } catch {
    throw new Error('Enter a valid HTTPS instance URL.')
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      'Use an HTTPS instance URL without credentials, query, or fragment.',
    )
  }
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/api/mobile/import`
  return url.toString()
}

export const importSelfhostConnections = async (
  instance: string,
  username: string,
  password: string,
) => {
  const url = selfhostImportUrl(instance)
  if (!username.trim() || !password)
    throw new Error('Enter your username and password.')
  const data = { username: username.trim(), password }
  let status: number
  let response: unknown
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
    const result = await CapacitorHttp.post({
      url,
      headers: { 'Content-Type': 'application/json' },
      data,
      disableRedirects: true,
    })
    status = result.status
    response = result.data
    if (typeof response === 'string') {
      try {
        response = JSON.parse(response)
      } catch {
        throw new Error(
          `The instance returned an unreadable response (${status}).`,
        )
      }
    }
  } else {
    const result = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
      redirect: 'error',
      cache: 'no-store',
    })
    status = result.status
    try {
      response = await result.json()
    } catch {
      throw new Error(
        `The instance returned an unreadable response (${status}).`,
      )
    }
  }
  if (status < 200 || status >= 300) {
    throw new Error(
      status === 401
        ? 'Invalid self-hosted username or password.'
        : `Import request failed (${status}).`,
    )
  }
  const changes = planSelfhostImport(response)
  const before = new Map<string, string | undefined>()
  for (const change of changes)
    before.set(change.key, await readSecret(change.key))
  try {
    for (const change of changes) {
      if (change.value === undefined) await removeSecret(change.key)
      else await writeSecret(change.key, change.value)
    }
  } catch (error) {
    const failures: string[] = []
    for (const [key, value] of before) {
      try {
        if (value === undefined) await removeSecret(key)
        else await writeSecret(key, value)
      } catch {
        failures.push(key)
      }
    }
    throw new Error(
      failures.length
        ? 'Import failed and some changes could not be rolled back. Check your connections.'
        : 'Import failed. Your previous connections were restored.',
      { cause: error },
    )
  }
  return (response as { connections: unknown[] }).connections.length
}
