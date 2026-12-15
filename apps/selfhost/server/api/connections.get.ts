import { requireUser } from '../utils/auth'
import { listConnections } from '../utils/repository'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const connections = await listConnections(user.id)
  return connections.map(({ id, platform, metadata, updatedAt }) => ({
    id,
    platform,
    metadata: JSON.parse(metadata) as Record<string, unknown>,
    updatedAt
  }))
})
