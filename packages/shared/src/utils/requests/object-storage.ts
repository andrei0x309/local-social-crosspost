import { AwsClient } from 'aws4fetch'
import { readSecret, removeSecret, writeSecret } from './secret-storage'
import { Capacitor, CapacitorHttp } from '@capacitor/core'

export type StorageProvider = 's3' | 'r2' | 'tigris' | 'oci'

export interface StorageConnection {
  provider: StorageProvider
  endpoint: string
  region: string
  bucket: string
  accessKeyId: string
  secretAccessKey: string
}

export const STORAGE_PREFIX = 'localcrosspost/'
export const STORAGE_KEY = 'localcrosspost.object-storage'

export const validateStorageConnection = (connection: StorageConnection) => {
  if (
    !connection ||
    !['s3', 'r2', 'tigris', 'oci'].includes(connection.provider) ||
    typeof connection.endpoint !== 'string' ||
    typeof connection.region !== 'string' ||
    typeof connection.bucket !== 'string' ||
    typeof connection.accessKeyId !== 'string' ||
    typeof connection.secretAccessKey !== 'string'
  ) {
    throw new Error('Complete all storage connection fields.')
  }
  let endpoint: URL
  try {
    endpoint = new URL(connection.endpoint)
  } catch {
    throw new Error('Enter a valid HTTPS storage endpoint.')
  }
  const hosts: Record<StorageProvider, RegExp> = {
    s3: /^s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com(?:\.cn)?$/,
    r2: /^[a-z0-9-]+(?:\.(?:eu|fedramp))?\.r2\.cloudflarestorage\.com$/,
    tigris: /^(fly\.storage\.tigris\.dev|t3\.storage\.dev)$/,
    oci: /^[a-z0-9-]+\.compat\.objectstorage\.[a-z0-9-]+\.(?:oraclecloud\.com|oci\.customer-oci\.com)$/,
  }
  if (
    endpoint.protocol !== 'https:' ||
    endpoint.username ||
    endpoint.password ||
    endpoint.port ||
    endpoint.pathname !== '/' ||
    endpoint.search ||
    endpoint.hash ||
    !hosts[connection.provider].test(endpoint.hostname)
  ) {
    throw new Error(
      'Use an official HTTPS endpoint for the selected storage provider.',
    )
  }
  if (
    !/^[a-z0-9-]{1,64}$/.test(connection.region) ||
    !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,254}$/.test(connection.bucket) ||
    !connection.accessKeyId.trim() ||
    connection.accessKeyId.length > 512 ||
    !connection.secretAccessKey.trim() ||
    connection.secretAccessKey.length > 1024
  ) {
    throw new Error('Enter a valid region, bucket, access key and secret key.')
  }
}

const objectUrl = (connection: StorageConnection, key: string) =>
  `${connection.endpoint.replace(/\/$/, '')}/${encodeURIComponent(connection.bucket)}/${key.split('/').map(encodeURIComponent).join('/')}`

const clientFor = (connection: StorageConnection) =>
  new AwsClient({
    accessKeyId: connection.accessKeyId,
    secretAccessKey: connection.secretAccessKey,
    region: connection.region,
    service: 's3',
    retries: 0,
  })

const asBase64 = (bytes: Uint8Array) => {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  }
  return btoa(binary)
}

const signedRequest = async (
  connection: StorageConnection,
  method: 'PUT' | 'DELETE',
  key: string,
  bytes?: Uint8Array,
  mimeType?: string,
) => {
  const signed = await clientFor(connection).sign(objectUrl(connection, key), {
    method,
    headers: mimeType ? { 'Content-Type': mimeType } : undefined,
    body: bytes ? new Uint8Array(bytes).buffer : undefined,
  })
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
    const headers: Record<string, string> = {}
    signed.headers.forEach((value, name) => {
      headers[name] = value
    })
    delete headers.host
    const response = await CapacitorHttp.request({
      url: signed.url,
      method,
      headers,
      ...(bytes ? { data: asBase64(bytes), dataType: 'file' as const } : {}),
      disableRedirects: true,
    })
    if (response.status < 200 || response.status >= 300) {
      throw new Error(
        `Storage ${method} failed (${response.status}). Check the endpoint, credentials and bucket permissions.`,
      )
    }
  } else {
    const response = await fetch(signed, { redirect: 'error' })
    if (!response.ok) {
      throw new Error(
        `Storage ${method} failed (${response.status}). Check the endpoint, credentials and bucket permissions.`,
      )
    }
  }
}

export const uploadStorageObject = async (
  connection: StorageConnection,
  bytes: Uint8Array,
  mimeType: string,
  filename: string,
) => {
  validateStorageConnection(connection)
  const extension = filename.match(/\.[a-z0-9]{1,10}$/i)?.[0] ?? ''
  const key = `${STORAGE_PREFIX}${crypto.randomUUID()}${extension.toLowerCase()}`
  await signedRequest(connection, 'PUT', key, bytes, mimeType)
  const url = new URL(objectUrl(connection, key))
  url.searchParams.set('X-Amz-Expires', '86400')
  const signed = await clientFor(connection).sign(url.toString(), {
    method: 'GET',
    aws: { signQuery: true },
  })
  return { key, url: signed.url }
}

export const deleteStorageObject = async (
  connection: StorageConnection,
  key: string,
) => {
  validateStorageConnection(connection)
  if (!key.startsWith(STORAGE_PREFIX))
    throw new Error(
      'Cannot delete an object outside the LocalCrosspost prefix.',
    )
  await signedRequest(connection, 'DELETE', key)
}

export const testStorageConnection = async (connection: StorageConnection) => {
  const uploaded = await uploadStorageObject(
    connection,
    new TextEncoder().encode('LocalCrosspost connection test'),
    'text/plain',
    'test.txt',
  )
  let readError: unknown
  try {
    const status =
      Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
        ? (
            await CapacitorHttp.get({
              url: uploaded.url,
              disableRedirects: true,
            })
          ).status
        : (await fetch(uploaded.url, { redirect: 'error' })).status
    if (status < 200 || status >= 300)
      throw new Error(
        `Storage temporary URL failed (${status}). Check read permissions.`,
      )
  } catch (error) {
    readError = error
  }
  try {
    await deleteStorageObject(connection, uploaded.key)
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Storage cleanup failed.'
    throw new Error(
      readError instanceof Error ? `${readError.message} ${message}` : message,
    )
  }
  if (readError) throw readError
}

export const getStoredStorageConnection = async (): Promise<
  StorageConnection | undefined
> => {
  const stored = await readSecret(STORAGE_KEY)
  if (!stored) return undefined
  const connection: StorageConnection = JSON.parse(stored)
  validateStorageConnection(connection)
  return connection
}

export const connectStoredStorage = async (connection: StorageConnection) => {
  if (await getStoredStorageConnection())
    throw new Error('Disconnect the current storage provider first.')
  await testStorageConnection(connection)
  await writeSecret(STORAGE_KEY, JSON.stringify(connection))
}

export const disconnectStoredStorage = () => removeSecret(STORAGE_KEY)
