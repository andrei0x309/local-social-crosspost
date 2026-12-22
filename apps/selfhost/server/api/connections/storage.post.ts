import { createError, readBody } from 'h3'
import {
  testStorageConnection,
  validateStorageConnection,
  type StorageConnection,
} from '../../../../../packages/shared/src/utils/requests/object-storage'
import { assertSameOrigin, requireUser } from '../../utils/auth'
import { sealSecret } from '../../utils/crypto'
import { getConnection, saveConnection } from '../../utils/repository'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const user = await requireUser(event)
  if (await getConnection(user.id, 'storage')) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Disconnect the current storage provider first.',
    })
  }
  const connection = await readBody<StorageConnection>(event)
  try {
    validateStorageConnection(connection)
    await testStorageConnection(connection)
  } catch (error) {
    throw createError({
      statusCode: 400,
      statusMessage:
        error instanceof Error ? error.message : 'Storage connection failed.',
    })
  }
  const metadata = {
    provider: connection.provider,
    endpoint: connection.endpoint,
    region: connection.region,
    bucket: connection.bucket,
  }
  await saveConnection({
    userId: user.id,
    platform: 'storage',
    encryptedSecret: sealSecret(connection),
    metadata,
  })
  return metadata
})
