import type { StorageProvider } from '../../../../packages/shared/src/utils/requests/object-storage'

export type ConnectionSummary = {
  id: string
  platform: string
  updatedAt: string
  metadata: {
    handle?: string
    did?: string
    accountAddress?: string
    walletAddress?: string
    accountHandle?: string
    accountName?: string
    accountAvatarUrl?: string
    channels?: Array<{
      id: string
      name: string
      displayName?: string | null
      externalLink?: string | null
      organizationId: string
    }>
    selectedChannelId?: string
    channelsCachedAt?: number
    mode?: 'direct' | 'buffer'
    username?: string
    instance?: string
    profileUrl?: string
    fid?: number
    provider?: StorageProvider
    bucket?: string
  }
}
