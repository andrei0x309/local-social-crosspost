export interface MastodonConnection {
  instance: string
  accessToken: string
  username: string
  profileUrl: string
}

export interface MastodonOAuth {
  instance: string
  clientId: string
  clientSecret: string
  verifier: string
}

export interface MastodonMedia {
  name: string
  type: string
  bytes: Uint8Array
}

export type MastodonRequest = (options: {
  url: string
  method: 'GET' | 'POST'
  token?: string
  body?: Record<string, unknown>
  file?: MastodonMedia
}) => Promise<unknown>

const redirectUri = 'urn:ietf:wg:oauth:2.0:oob'
const scopes = 'read:accounts write:statuses write:media'
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const mastodonInstance = (value: string) => {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    throw new Error('Enter a valid HTTPS Mastodon instance URL.')
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/' ||
    !url.hostname ||
    url.href.length > 2048
  ) {
    throw new Error(
      'Enter an HTTPS instance URL without a path, credentials, query, or fragment.',
    )
  }
  return url.origin
}

const endpoint = (instance: string, path: string) =>
  `${mastodonInstance(instance)}${path}`
const encoded = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

export const beginMastodonOAuth = async (
  instanceValue: string,
  request: MastodonRequest,
) => {
  const instance = mastodonInstance(instanceValue)
  const client = await request({
    url: endpoint(instance, '/api/v1/apps'),
    method: 'POST',
    body: { client_name: 'LocalCrosspost', redirect_uris: redirectUri, scopes },
  })
  if (
    !record(client) ||
    typeof client.client_id !== 'string' ||
    !client.client_id ||
    typeof client.client_secret !== 'string' ||
    !client.client_secret
  ) {
    throw new Error('Mastodon returned incomplete application credentials.')
  }
  const verifier = encoded(crypto.getRandomValues(new Uint8Array(32)))
  const challenge = encoded(
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)),
    ),
  )
  const authorization = new URL(endpoint(instance, '/oauth/authorize'))
  authorization.search = new URLSearchParams({
    response_type: 'code',
    client_id: client.client_id,
    redirect_uri: redirectUri,
    scope: scopes,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  }).toString()
  const pending: MastodonOAuth = {
    instance,
    clientId: client.client_id,
    clientSecret: client.client_secret,
    verifier,
  }
  return { authorizationUrl: authorization.href, pending }
}

export const connectMastodonToken = async (
  instanceValue: string,
  tokenValue: string,
  request: MastodonRequest,
): Promise<MastodonConnection> => {
  const instance = mastodonInstance(instanceValue)
  const token = tokenValue.trim()
  if (!token || token.length > 10000)
    throw new Error('Enter a Mastodon access token.')
  const account = await request({
    url: endpoint(instance, '/api/v1/accounts/verify_credentials'),
    method: 'GET',
    token,
  })
  if (
    !record(account) ||
    typeof account.username !== 'string' ||
    !/^[a-z0-9_]+$/i.test(account.username)
  ) {
    throw new Error('Mastodon returned an invalid account.')
  }
  return {
    instance,
    accessToken: token,
    username: account.username,
    profileUrl: `${instance}/@${account.username}`,
  }
}

export const finishMastodonOAuth = async (
  pending: MastodonOAuth,
  codeValue: string,
  request: MastodonRequest,
) => {
  const code = codeValue.trim()
  if (!code || code.length > 4096)
    throw new Error('Enter the Mastodon authorization code.')
  const token = await request({
    url: endpoint(pending.instance, '/oauth/token'),
    method: 'POST',
    body: {
      grant_type: 'authorization_code',
      client_id: pending.clientId,
      client_secret: pending.clientSecret,
      redirect_uri: redirectUri,
      code,
      code_verifier: pending.verifier,
    },
  })
  if (
    !record(token) ||
    typeof token.access_token !== 'string' ||
    !token.access_token
  ) {
    throw new Error('Mastodon did not return an access token.')
  }
  return connectMastodonToken(pending.instance, token.access_token, request)
}

export const publishMastodon = async (
  connection: MastodonConnection,
  text: string,
  files: MastodonMedia[],
  request: MastodonRequest,
) => {
  if (!text.trim() && !files.length)
    throw new Error('Enter text or attach media before posting to Mastodon.')
  if (files.length > 4)
    throw new Error('Mastodon supports at most four attachments.')
  const mediaIds: string[] = []
  for (const file of files) {
    if (!file.bytes.length || !/^(image|video|audio)\//.test(file.type))
      throw new Error('Mastodon accepts image, video, or audio files.')
    const uploaded = await request({
      url: endpoint(connection.instance, '/api/v1/media'),
      method: 'POST',
      token: connection.accessToken,
      file,
    })
    if (!record(uploaded) || typeof uploaded.id !== 'string' || !uploaded.id)
      throw new Error('Mastodon did not confirm the media upload.')
    mediaIds.push(uploaded.id)
  }
  let post: unknown
  try {
    post = await request({
      url: endpoint(connection.instance, '/api/v1/statuses'),
      method: 'POST',
      token: connection.accessToken,
      body: {
        status: text,
        ...(mediaIds.length ? { media_ids: mediaIds } : {}),
      },
    })
  } catch (error) {
    throw new Error(
      `Could not confirm the Mastodon post. Check your profile before retrying. ${error instanceof Error ? error.message : ''}`,
      { cause: error },
    )
  }
  if (!record(post) || typeof post.id !== 'string' || !post.id)
    throw new Error(
      'Mastodon did not confirm the post. Check your profile before retrying.',
    )
  return { id: post.id }
}
