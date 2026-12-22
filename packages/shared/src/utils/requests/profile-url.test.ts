import { expect, test } from 'bun:test'
import { bufferProfileUrl, profileUrl } from './profile-url'

test('builds profile links from connected identities without accepting arbitrary URLs', () => {
  expect(profileUrl('bsky', 'did:plc:abc')).toBe(
    'https://bsky.app/profile/did%3Aplc%3Aabc',
  )
  expect(profileUrl('lens', '@alice.lens')).toBe('https://palus.app/u/alice')
  expect(profileUrl('lens', 'lens/welcome_to_yup')).toBe(
    'https://palus.app/u/welcome_to_yup',
  )
  expect(profileUrl('lens', 'other/welcome_to_yup')).toBeUndefined()
  expect(profileUrl('threads', '@alice.name')).toBe(
    'https://www.threads.com/@alice.name',
  )
  expect(profileUrl('x', '@alice')).toBe('https://x.com/alice')
  expect(profileUrl('x', 'https://evil.example')).toBeUndefined()
  expect(profileUrl('threads', '../alice')).toBeUndefined()
  expect(
    bufferProfileUrl('x', {
      name: 'other',
      externalLink: 'https://x.com/alice',
    }),
  ).toBe('https://x.com/alice')
  expect(
    bufferProfileUrl('threads', {
      name: 'alice',
      externalLink: 'https://evil.example/alice',
    }),
  ).toBe('https://www.threads.com/@alice')
})
