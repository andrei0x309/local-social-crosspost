import { expect, test } from 'bun:test'
import {
  beginMastodonOAuth,
  connectMastodonToken,
  finishMastodonOAuth,
  mastodonInstance,
  publishMastodon,
  type MastodonRequest,
} from './mastodon-api'

test('requires a clean HTTPS instance origin', () => {
  expect(mastodonInstance('https://social.example/')).toBe(
    'https://social.example',
  )
  for (const value of [
    'http://social.example',
    'https://user:pass@social.example',
    'https://social.example/path',
    'https://social.example/?x=1',
  ]) {
    expect(() => mastodonInstance(value)).toThrow()
  }
})

test('registers an OAuth app, exchanges the code, and validates the account', async () => {
  const calls: Parameters<MastodonRequest>[0][] = []
  const request: MastodonRequest = async (call) => {
    calls.push(call)
    if (call.url.endsWith('/api/v1/apps'))
      return { client_id: 'client', client_secret: 'secret' }
    if (call.url.endsWith('/oauth/token')) return { access_token: 'token' }
    return { username: 'alice' }
  }
  const { pending, authorizationUrl } = await beginMastodonOAuth(
    'https://social.example',
    request,
  )
  const url = new URL(authorizationUrl)
  expect(url.searchParams.get('code_challenge_method')).toBe('S256')
  expect(url.searchParams.get('redirect_uri')).toBe('urn:ietf:wg:oauth:2.0:oob')
  const connection = await finishMastodonOAuth(pending, 'code', request)
  expect(connection).toEqual({
    instance: 'https://social.example',
    username: 'alice',
    accessToken: 'token',
    profileUrl: 'https://social.example/@alice',
  })
  expect(calls[1]?.body?.code_verifier).toBe(pending.verifier)
  expect(calls[2]?.token).toBe('token')
})

test('uploads media to the chosen instance before publishing', async () => {
  const calls: Parameters<MastodonRequest>[0][] = []
  const request: MastodonRequest = async (call) => {
    calls.push(call)
    if (call.url.endsWith('/verify_credentials')) return { username: 'alice' }
    return { id: call.file ? 'media-1' : 'post-1' }
  }
  const connection = await connectMastodonToken(
    'https://social.example',
    'token',
    request,
  )
  expect(
    await publishMastodon(
      connection,
      'Hello',
      [{ name: 'a.png', type: 'image/png', bytes: new Uint8Array([1]) }],
      request,
    ),
  ).toEqual({ id: 'post-1' })
  expect(calls[1]?.url).toBe('https://social.example/api/v1/media')
  expect(calls[2]?.body).toEqual({ status: 'Hello', media_ids: ['media-1'] })
  await expect(
    publishMastodon(
      connection,
      'Hello',
      Array(5).fill({
        name: 'a.png',
        type: 'image/png',
        bytes: new Uint8Array([1]),
      }),
      request,
    ),
  ).rejects.toThrow('four attachments')
})
