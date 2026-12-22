import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core'

const API = 'https://api.farcaster.xyz'
const nativeUpload = registerPlugin<{
  uploadVideo(options: {
    url: string
    data: string
  }): Promise<{ status: number; offset?: string }>
}>('FarcasterUpload')

export interface FarcasterConnection {
  token: string
  fid: number
  username: string
  expiresAt?: number
}

export interface FarcasterAuthRequest {
  method: 'generateToken'
  params: {
    timestamp: number
    expiresAt: number
    handoff: 'mobile_qr'
    nonce: string
  }
}

const native = () =>
  Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'

class FarcasterApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

const apiRequest = async <T>(
  path: string,
  method: 'GET' | 'POST' | 'PUT',
  token: string,
  body?: unknown,
  deviceId?: string,
): Promise<T> => {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (deviceId) headers['fc-device-id'] = deviceId
  let status: number
  let data: unknown
  if (native()) {
    const response = await CapacitorHttp.request({
      url: `${API}${path}`,
      method,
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
        throw new FarcasterApiError(
          status,
          `Farcaster returned an unreadable response (${status}).`,
        )
      }
    }
  } else {
    const response = await fetch(`${API}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
    })
    status = response.status
    try {
      data = await response.json()
    } catch {
      throw new FarcasterApiError(
        status,
        `Farcaster returned an unreadable response (${status}).`,
      )
    }
  }
  if (status < 200 || status >= 300 || !data || typeof data !== 'object') {
    const message =
      data &&
      typeof data === 'object' &&
      'message' in data &&
      typeof data.message === 'string'
        ? data.message
        : `Request failed (${status}).`
    throw new FarcasterApiError(status, `Farcaster: ${message}`)
  }
  return data as T
}

export const connectFarcasterToken = async (
  value: string,
  expiresAt?: number,
): Promise<FarcasterConnection> => {
  const token = value.trim()
  if (!token || token.length > 10000)
    throw new Error('Enter a Farcaster token.')
  let response: { result?: { user?: { fid?: number; username?: string } } }
  try {
    response = await apiRequest('/v2/me', 'GET', token)
  } catch (error) {
    if (
      error instanceof FarcasterApiError &&
      [400, 401, 403].includes(error.status)
    ) {
      throw new Error(
        `Invalid or expired Farcaster token (HTTP ${error.status}).`,
        { cause: error },
      )
    }
    throw error
  }
  const user = response.result?.user
  if (
    !user ||
    !Number.isSafeInteger(user.fid) ||
    !user.fid ||
    !user.username ||
    !/^[a-z0-9_.-]+$/i.test(user.username)
  ) {
    throw new Error('Farcaster did not return a valid account.')
  }
  return {
    token,
    fid: user.fid,
    username: user.username,
    ...(expiresAt ? { expiresAt } : {}),
  }
}

export const createFarcasterAuthRequest = (): FarcasterAuthRequest => {
  const timestamp = Date.now()
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
  return {
    method: 'generateToken',
    params: {
      timestamp,
      expiresAt: timestamp + 86_400_000_000,
      handoff: 'mobile_qr',
      nonce,
    },
  }
}

export const farcasterAuthMessage = (request: FarcasterAuthRequest) =>
  JSON.stringify({
    method: request.method,
    params: {
      expiresAt: request.params.expiresAt,
      handoff: request.params.handoff,
      nonce: request.params.nonce,
      timestamp: request.params.timestamp,
    },
  })

export const exchangeFarcasterSignature = async (
  request: FarcasterAuthRequest,
  signature: string,
): Promise<FarcasterConnection> => {
  if (
    request?.method !== 'generateToken' ||
    request.params?.handoff !== 'mobile_qr' ||
    !Number.isSafeInteger(request.params.timestamp) ||
    !Number.isSafeInteger(request.params.expiresAt) ||
    Math.abs(Date.now() - request.params.timestamp) > 10 * 60_000 ||
    request.params.expiresAt !== request.params.timestamp + 86_400_000_000 ||
    !/^[a-f0-9]{32}$/.test(request.params.nonce) ||
    !/^0x[0-9a-f]{130}$/i.test(signature)
  ) {
    throw new Error('Invalid Farcaster wallet authorization.')
  }
  const bytes = Array.from({ length: 65 }, (_, index) =>
    String.fromCharCode(
      parseInt(signature.slice(2 + index * 2, 4 + index * 2), 16),
    ),
  ).join('')
  const response = await apiRequest<{
    result?: { token?: { secret?: string; expiresAt?: number } }
  }>(
    '/v2/onboarding-state',
    'PUT',
    `eip191:${btoa(bytes)}`,
    { authRequest: request },
    crypto.randomUUID(),
  )
  const token = response.result?.token
  if (!token?.secret)
    throw new Error('Farcaster did not return a wallet token.')
  return connectFarcasterToken(
    token.secret,
    token.expiresAt ?? request.params.expiresAt,
  )
}

const uploadUrl = (value: string, hosts: string[]) => {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error('Farcaster returned an invalid media upload URL.')
  }
  if (
    url.protocol !== 'https:' ||
    !hosts.includes(url.hostname) ||
    url.port ||
    url.username ||
    url.password
  ) {
    throw new Error('Farcaster returned an unsupported media upload host.')
  }
  return url
}

const base64 = async (file: Blob) => {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 32768) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768))
  }
  return btoa(binary)
}

const uploadImage = async (token: string, file: File) => {
  const response = await apiRequest<{
    result?: { url?: string; optimisticImageId?: string }
  }>('/v1/generate-image-upload-url', 'POST', token, {})
  const result = response.result
  if (
    !result?.url ||
    !result.optimisticImageId ||
    !/^[a-z0-9-]+$/i.test(result.optimisticImageId)
  ) {
    throw new Error('Farcaster did not return valid image upload details.')
  }
  const url = uploadUrl(result.url, ['upload.imagedelivery.net']).href
  let status: number
  if (native()) {
    const uploaded = await CapacitorHttp.post({
      url,
      headers: { 'Content-Type': 'multipart/form-data' },
      dataType: 'formData',
      data: [
        {
          type: 'base64File',
          key: 'file',
          value: await base64(file),
          fileName: 'image',
          contentType: file.type,
        },
      ],
      disableRedirects: true,
    })
    status = uploaded.status
  } else {
    const body = new FormData()
    body.append('file', file)
    const uploaded = await fetch(url, {
      method: 'POST',
      body,
      redirect: 'error',
    })
    status = uploaded.status
  }
  if (status < 200 || status >= 300)
    throw new Error(`Farcaster image upload failed (${status}).`)
  return `https://imagedelivery.net/BXluQx4ige9GuW0Ia56BHw/${result.optimisticImageId}/original`
}

const uploadVideo = async (token: string, file: File) => {
  const prepared = await apiRequest<{
    result?: { videoId?: string; uploadUrl?: string }
  }>('/v1/prepare-video-upload', 'POST', token, {
    supportsDynamicUpload: true,
    videoSizeBytes: file.size,
  })
  const result = prepared.result
  if (
    !result?.uploadUrl ||
    !result.videoId ||
    !/^[a-z0-9-]+$/i.test(result.videoId)
  ) {
    throw new Error('Farcaster did not return valid video upload details.')
  }
  const uploadHosts = ['stream.farcaster.xyz', 'upload.videodelivery.net']
  const endpoint = uploadUrl(result.uploadUrl, uploadHosts)
  const metadata = `name ${btoa('video')},filetype ${btoa(file.type)}`
  let status: number
  let location: string | null
  if (native()) {
    const created = await CapacitorHttp.post({
      url: endpoint.href,
      headers: {
        'Tus-Resumable': '1.0.0',
        'Upload-Length': String(file.size),
        'Upload-Metadata': metadata,
      },
      disableRedirects: true,
    })
    status = created.status
    location =
      Object.entries(created.headers).find(
        ([key]) => key.toLowerCase() === 'location',
      )?.[1] ?? null
  } else {
    const created = await fetch(endpoint.href, {
      method: 'POST',
      headers: {
        'Tus-Resumable': '1.0.0',
        'Upload-Length': String(file.size),
        'Upload-Metadata': metadata,
      },
      redirect: 'error',
    })
    status = created.status
    location = created.headers.get('Location')
  }
  if (status !== 201 || !location)
    throw new Error(`Farcaster video upload initialization failed (${status}).`)
  const target = uploadUrl(new URL(location, endpoint).href, uploadHosts).href
  const headers = {
    'Tus-Resumable': '1.0.0',
    'Upload-Offset': '0',
    'Content-Type': 'application/offset+octet-stream',
  }
  let offset: string | null | undefined
  if (native()) {
    const uploaded = await nativeUpload.uploadVideo({
      url: target,
      data: await base64(file),
    })
    status = uploaded.status
    offset = uploaded.offset
  } else {
    const uploaded = await fetch(target, {
      method: 'PATCH',
      headers,
      body: file,
      redirect: 'error',
    })
    status = uploaded.status
    offset = uploaded.headers.get('Upload-Offset')
  }
  if (status !== 204 || offset !== String(file.size))
    throw new Error(`Farcaster video upload was not confirmed (${status}).`)
  for (let attempt = 0; attempt < 60; attempt++) {
    const state = await apiRequest<{
      result?: { video?: { state?: string; embed?: { sourceUrl?: string } } }
    }>(
      `/v1/uploaded-video?videoId=${encodeURIComponent(result.videoId)}`,
      'GET',
      token,
    )
    const source = state.result?.video?.embed?.sourceUrl
    if (
      state.result?.video?.state === 'ready' &&
      source &&
      /^https:\/\//i.test(source)
    )
      return source
    if (
      state.result?.video?.state === 'error' ||
      state.result?.video?.state === 'failed'
    )
      throw new Error('Farcaster could not process the uploaded video.')
    if (attempt < 59) await new Promise((resolve) => setTimeout(resolve, 5000))
  }
  throw new Error('Farcaster video processing timed out. Try again later.')
}

export const publishFarcaster = async (
  connection: FarcasterConnection,
  text: string,
  files: File[],
) => {
  if (!text.trim() || new TextEncoder().encode(text).length > 1024)
    throw new Error(
      'Farcaster posts must contain between 1 and 1024 UTF-8 bytes.',
    )
  if (files.length > 2)
    throw new Error('Farcaster supports at most two media embeds.')
  for (const file of files) {
    const image = file.type.startsWith('image/')
    const video = file.type.startsWith('video/')
    if (!image && !video)
      throw new Error('Farcaster supports image and video attachments.')
    if (!file.size || file.size > (image ? 10 : 5) * 1024 * 1024)
      throw new Error(
        `${file.name} is empty or exceeds the ${image ? 10 : 5} MB limit.`,
      )
  }
  const embeds: string[] = []
  for (const file of files)
    embeds.push(
      await (file.type.startsWith('image/')
        ? uploadImage(connection.token, file)
        : uploadVideo(connection.token, file)),
    )
  let response: { result?: { cast?: { hash?: string } } }
  try {
    response = await apiRequest('/v2/casts', 'POST', connection.token, {
      text,
      embeds,
    })
  } catch (error) {
    throw new Error(
      `Could not confirm the Farcaster post. Check your profile before retrying. ${error instanceof Error ? error.message : ''}`,
    )
  }
  const hash = response.result?.cast?.hash
  if (!hash || !/^0x[0-9a-f]+$/i.test(hash))
    throw new Error(
      'Farcaster did not confirm the cast. Check your profile before retrying.',
    )
  return { hash }
}
