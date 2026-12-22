import type { TPlatform } from 'shared/src/types/web3-posting'
import type { IMainStore } from 'shared/src/types/store'

export const getMaxCharCount = (platforms: TPlatform[]) => {
  if (platforms.includes('x')) return 280
  if (platforms.includes('bsky')) return 300
  if (platforms.includes('threads')) return 500
  if (platforms.includes('mastodon')) return 500
  if (platforms.includes('farcaster')) return 1024
  if (platforms.includes('lens')) return 25000
  return 1000
}

export const canPost = (store: IMainStore) => {
  return (
    store.userData.connected?.bsky ||
    store.userData.connected?.lens ||
    store.userData.connected?.x ||
    store.userData.connected?.threads ||
    store.userData.connected?.farcaster ||
    store.userData.connected?.mastodon
  )
}
