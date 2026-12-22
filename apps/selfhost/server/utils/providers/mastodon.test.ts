import { expect, test } from 'bun:test'
import { isPublicMastodonAddress, requestMastodon } from './mastodon'

test('blocks local, reserved, mapped and translation addresses', async () => {
  for (const address of [
    '127.0.0.1',
    '10.0.0.1',
    '169.254.169.254',
    '100.64.0.1',
    '::1',
    '::ffff:127.0.0.1',
    'fc00::1',
    '64:ff9b::a9fe:a9fe',
    '2002:a9fe:a9fe::',
  ]) {
    expect(isPublicMastodonAddress(address)).toBe(false)
  }
  expect(isPublicMastodonAddress('8.8.8.8')).toBe(true)
  expect(isPublicMastodonAddress('2606:4700:4700::1111')).toBe(true)
  await expect(
    requestMastodon({ url: 'https://127.0.0.1/api/v1/apps', method: 'GET' }),
  ).rejects.toThrow('public IP address')
})
