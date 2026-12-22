import { getRequestHeader, setResponseHeader } from 'h3'
import { requirePostingUser } from '../utils/auth'
import { listConnections } from '../utils/repository'

export default defineEventHandler(async (event) => {
  const user = await requirePostingUser(event)
  const connections = await listConnections(user.id)
  setResponseHeader(event, 'Cache-Control', 'no-store')
  if (getRequestHeader(event, 'authorization')) {
    return connections
      .filter(({ platform }) => platform !== 'storage')
      .map(({ platform }) => ({
        platform: platform === 'buffer' ? 'x' : platform,
        connected: true,
      }))
  }
  return connections.map(({ id, platform, metadata, updatedAt }) => ({
    id,
    platform,
    metadata: JSON.parse(metadata) as Record<string, unknown>,
    updatedAt,
  }))
})
