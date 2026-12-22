import { expect, test } from 'bun:test'
import { normalizeConnectionOrder } from './connection-order'

test('restores a saved order while adding new platforms and removing duplicates', () => {
  expect(normalizeConnectionOrder(['lens', 'x', 'lens', 'unknown'])).toEqual([
    'lens',
    'x',
    'threads',
    'bsky',
    'mastodon',
    'farcaster',
  ])
  expect(normalizeConnectionOrder(null)).toEqual([
    'x',
    'threads',
    'bsky',
    'mastodon',
    'farcaster',
    'lens',
  ])
})
