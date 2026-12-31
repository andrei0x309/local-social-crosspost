export type ProfilePlatform = 'bsky' | 'lens' | 'x' | 'threads' | 'farcaster'

export const profileUrl = (
  platform: ProfilePlatform,
  identity?: string,
): string | undefined => {
  const name = identity?.trim().replace(/^@/, '')
  if (!name) return undefined
  switch (platform) {
    case 'bsky':
      return /^[a-z0-9.:-]+$/i.test(name)
        ? `https://bsky.app/profile/${name.startsWith('did:') ? name : encodeURIComponent(name)}`
        : undefined
    case 'lens': {
      const handle = name.replace(/^lens\//i, '').replace(/\.lens$/i, '')
      return /^[a-z0-9_.-]+$/i.test(handle)
        ? `https://palus.app/u/${encodeURIComponent(handle)}`
        : undefined
    }

    case 'x':
      return /^[a-z0-9_]{1,15}$/i.test(name)
        ? `https://x.com/${name}`
        : undefined
    case 'threads':
      return /^[a-z0-9_.]+$/i.test(name)
        ? `https://www.threads.com/@${name}`
        : undefined
    case 'farcaster':
      return /^[a-z0-9_.-]+$/i.test(name)
        ? `https://farcaster.xyz/${name}`
        : undefined
  }
}

export const bufferProfileUrl = (
  platform: 'x' | 'threads',
  channel?: { name: string; externalLink?: string | null },
) => {
  if (!channel) return undefined
  if (channel.externalLink) {
    try {
      const url = new URL(
        channel.externalLink.startsWith('http')
          ? channel.externalLink
          : `https://${channel.externalLink}`,
      )
      const hosts =
        platform === 'x'
          ? ['x.com', 'twitter.com', 'www.x.com', 'www.twitter.com']
          : ['threads.com', 'www.threads.com', 'threads.net', 'www.threads.net']
      if (
        url.protocol === 'https:' &&
        hosts.includes(url.hostname) &&
        !url.port &&
        !url.username &&
        !url.password
      )
        return url.href
    } catch {
      // Fall back to the cached channel handle.
    }
  }
  return profileUrl(platform, channel.name)
}
