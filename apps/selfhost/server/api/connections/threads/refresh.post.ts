import { assertSameOrigin, requireUser } from '../../../utils/auth'
import { refreshBufferChannels } from '../../../utils/providers/buffer'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const user = await requireUser(event)
  return refreshBufferChannels(user.id, 'threads')
})
