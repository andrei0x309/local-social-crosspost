import { createError, readBody } from 'h3'
import { connectThreadsToken } from '../../../../../packages/shared/src/utils/requests/threads-api'
import { assertSameOrigin, requireUser } from '../../utils/auth'
import { sealSecret } from '../../utils/crypto'
import { getConnection, saveConnection } from '../../utils/repository'
import { connectBuffer } from '../../utils/providers/buffer'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const user = await requireUser(event)
  if (await getConnection(user.id, 'threads')) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Disconnect Threads before connecting another method.',
    })
  }
  const body = await readBody<{ mode?: string; credential?: string }>(event)
  if (
    !['direct', 'buffer'].includes(body?.mode || '') ||
    typeof body?.credential !== 'string' ||
    !body.credential.trim() ||
    body.credential.length > 4096
  ) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Choose a Threads method and enter its credential.',
    })
  }
  if (body.mode === 'buffer')
    return connectBuffer(user.id, body.credential, 'threads')
  let session: Awaited<ReturnType<typeof connectThreadsToken>>
  try {
    session = await connectThreadsToken(body.credential)
  } catch (error) {
    throw createError({
      statusCode: 400,
      statusMessage:
        error instanceof Error ? error.message : 'Could not connect Threads.',
    })
  }
  const metadata = { mode: 'direct', username: session.username }
  await saveConnection({
    userId: user.id,
    platform: 'threads',
    encryptedSecret: sealSecret(session),
    metadata,
  })
  return metadata
})
