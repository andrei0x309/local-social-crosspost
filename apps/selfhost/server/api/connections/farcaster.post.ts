import { createError, readBody } from 'h3'
import {
  connectFarcasterToken,
  exchangeFarcasterSignature,
  type FarcasterAuthRequest,
} from '../../../../../packages/shared/src/utils/requests/farcaster-api'
import { assertSameOrigin, requireUser } from '../../utils/auth'
import { sealSecret } from '../../utils/crypto'
import { saveConnection } from '../../utils/repository'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const user = await requireUser(event)
  const body = await readBody<{
    token?: string
    authRequest?: FarcasterAuthRequest
    signature?: string
  }>(event)
  let connection: Awaited<ReturnType<typeof connectFarcasterToken>>
  try {
    if (typeof body?.token === 'string')
      connection = await connectFarcasterToken(body.token)
    else if (body?.authRequest && typeof body.signature === 'string')
      connection = await exchangeFarcasterSignature(
        body.authRequest,
        body.signature,
      )
    else throw new Error('Enter a Farcaster token or sign with your wallet.')
  } catch (error) {
    throw createError({
      statusCode: 400,
      statusMessage:
        error instanceof Error ? error.message : 'Could not connect Farcaster.',
    })
  }
  const metadata = {
    fid: connection.fid,
    username: connection.username,
    expiresAt: connection.expiresAt,
  }
  await saveConnection({
    userId: user.id,
    platform: 'farcaster',
    encryptedSecret: sealSecret(connection),
    metadata,
  })
  return metadata
})
