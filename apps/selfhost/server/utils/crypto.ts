import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { createError } from 'h3'

const scryptAsync = promisify(scrypt)
let encryptionKey: Buffer | undefined

const getEncryptionKey = () => {
  if (encryptionKey) return encryptionKey

  const configured = process.env.APP_ENCRYPTION_KEY
  if (configured) {
    const key = /^[\da-f]{64}$/i.test(configured)
      ? Buffer.from(configured, 'hex')
      : Buffer.from(configured, 'base64')
    if (
      key.length !== 32 ||
      (!/^[A-Za-z0-9+/]{43}=?$/.test(configured) &&
        !/^[\da-f]{64}$/i.test(configured))
    ) {
      throw createError({
        statusCode: 500,
        statusMessage:
          'APP_ENCRYPTION_KEY must be a 32-byte value encoded as hex or base64.',
      })
    }
    encryptionKey = key
    return key
  }

  const databaseUrl = process.env.DATABASE_URL?.trim().toLowerCase()
  if (
    databaseUrl?.startsWith('postgres://') ||
    databaseUrl?.startsWith('postgresql://')
  ) {
    throw createError({
      statusCode: 500,
      statusMessage:
        'APP_ENCRYPTION_KEY is required when PostgreSQL is configured.',
    })
  }

  const directory = resolve(process.env.APP_DATA_DIR || './data')
  mkdirSync(directory, { recursive: true })
  const keyPath = join(directory, '.encryption-key')
  try {
    encryptionKey = readFileSync(keyPath)
  } catch (error) {
    if (
      !error ||
      typeof error !== 'object' ||
      !('code' in error) ||
      error.code !== 'ENOENT'
    ) {
      throw error
    }
    const key = randomBytes(32)
    try {
      writeFileSync(keyPath, key, { flag: 'wx', mode: 0o600 })
      encryptionKey = key
    } catch (writeError) {
      if (
        !writeError ||
        typeof writeError !== 'object' ||
        !('code' in writeError) ||
        writeError.code !== 'EEXIST'
      ) {
        throw writeError
      }
      encryptionKey = readFileSync(keyPath)
    }
  }
  if (encryptionKey.length !== 32) {
    throw createError({
      statusCode: 500,
      statusMessage: 'The stored application encryption key is invalid.',
    })
  }
  return encryptionKey
}

export const assertEncryptionKey = () => {
  getEncryptionKey()
}

export const hashPassword = async (password: string) => {
  const salt = randomBytes(16)
  const derivedKey = (await scryptAsync(password, salt, 64)) as Buffer
  return `scrypt:${salt.toString('base64')}:${derivedKey.toString('base64')}`
}

export const verifyPassword = async (password: string, storedHash: string) => {
  const [algorithm, saltValue, hashValue] = storedHash.split(':')
  if (algorithm !== 'scrypt' || !saltValue || !hashValue) return false

  const salt = Buffer.from(saltValue, 'base64')
  const expected = Buffer.from(hashValue, 'base64')
  if (salt.length !== 16 || expected.length !== 64) return false
  const actual = (await scryptAsync(password, salt, expected.length)) as Buffer
  return timingSafeEqual(actual, expected)
}

export const sealSecret = (secret: unknown) => {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', getEncryptionKey(), iv)
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(secret), 'utf8'),
    cipher.final(),
  ])
  return `v1.${iv.toString('base64')}.${cipher.getAuthTag().toString('base64')}.${ciphertext.toString('base64')}`
}

export const openSecret = <T>(sealed: string): T => {
  const [version, ivValue, tagValue, ciphertextValue] = sealed.split('.')
  if (version !== 'v1' || !ivValue || !tagValue || !ciphertextValue) {
    throw createError({
      statusCode: 500,
      statusMessage: 'Stored provider credentials are invalid.',
    })
  }
  try {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      getEncryptionKey(),
      Buffer.from(ivValue, 'base64'),
    )
    decipher.setAuthTag(Buffer.from(tagValue, 'base64'))
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(ciphertextValue, 'base64')),
      decipher.final(),
    ]).toString('utf8')
    return JSON.parse(plaintext) as T
  } catch {
    throw createError({
      statusCode: 500,
      statusMessage:
        'Could not decrypt saved provider credentials. Check APP_ENCRYPTION_KEY.',
    })
  }
}

export const hashSessionToken = (token: string) =>
  createHash('sha256').update(token).digest('hex')
