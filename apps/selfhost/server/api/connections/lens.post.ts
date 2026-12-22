import { assertSameOrigin, requireUser } from '../../utils/auth'
import { connectLensSession } from '../../utils/providers/lens'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const user = await requireUser(event)
  const body = await readBody<{
    accountAddress?: string
    walletAddress?: string
    accessToken?: string
    refreshToken?: string
    accountHandle?: string
    accountName?: string
    accountAvatarUrl?: string
  }>(event)
  return connectLensSession(user.id, {
    accountAddress:
      typeof body?.accountAddress === 'string' ? body.accountAddress : '',
    walletAddress:
      typeof body?.walletAddress === 'string' ? body.walletAddress : '',
    accessToken: typeof body?.accessToken === 'string' ? body.accessToken : '',
    refreshToken:
      typeof body?.refreshToken === 'string' ? body.refreshToken : '',
    accountHandle:
      typeof body?.accountHandle === 'string' ? body.accountHandle : undefined,
    accountName:
      typeof body?.accountName === 'string' ? body.accountName : undefined,
    accountAvatarUrl:
      typeof body?.accountAvatarUrl === 'string'
        ? body.accountAvatarUrl
        : undefined,
  })
})
