import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createClient } from '@libsql/client'
import { drizzle as drizzleSqlite } from 'drizzle-orm/libsql'
import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js'
import { sql } from 'drizzle-orm'
import postgres from 'postgres'
import { assertEncryptionKey } from './crypto'
import * as sqliteSchema from '../db/schema/sqlite'
import * as postgresSchema from '../db/schema/postgres'

const sqliteStatements = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY NOT NULL,
    username TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  'CREATE UNIQUE INDEX IF NOT EXISTS users_username_unique ON users (username)',
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL
  )`,
  'CREATE UNIQUE INDEX IF NOT EXISTS sessions_token_hash_unique ON sessions (token_hash)',
  `CREATE TABLE IF NOT EXISTS connections (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    platform TEXT NOT NULL,
    encrypted_secret TEXT NOT NULL,
    metadata TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  'CREATE UNIQUE INDEX IF NOT EXISTS connections_user_platform_unique ON connections (user_id, platform)',
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS api_tokens (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    token_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  'CREATE UNIQUE INDEX IF NOT EXISTS api_tokens_hash_unique ON api_tokens (token_hash)',
]

const createSqliteDatabase = (url: string) => {
  const client = createClient({ url })
  return { client, db: drizzleSqlite(client, { schema: sqliteSchema }) }
}

const createPostgresDatabase = (url: string) => {
  const client = postgres(url, { max: 1, prepare: false })
  return { client, db: drizzlePostgres({ client, schema: postgresSchema }) }
}

export type SqliteDatabase = ReturnType<typeof createSqliteDatabase>
export type PostgresDatabase = ReturnType<typeof createPostgresDatabase>
export type DatabaseHandle =
  | {
      dialect: 'sqlite'
      db: SqliteDatabase['db']
      client: SqliteDatabase['client']
    }
  | {
      dialect: 'postgres'
      db: PostgresDatabase['db']
      client: PostgresDatabase['client']
    }

let databasePromise: Promise<DatabaseHandle> | undefined

const initializeSchema = async (database: DatabaseHandle) => {
  if (database.dialect === 'sqlite') {
    await database.db.run(sql.raw('PRAGMA foreign_keys = ON'))
    for (const statement of sqliteStatements) {
      await database.db.run(sql.raw(statement))
    }
    await database.db
      .insert(sqliteSchema.settings)
      .values({ key: 'registration_open', value: 'true' })
      .onConflictDoNothing()
    return
  }

  for (const statement of sqliteStatements) {
    await database.db.execute(sql.raw(statement))
  }
  await database.db
    .insert(postgresSchema.settings)
    .values({ key: 'registration_open', value: 'true' })
    .onConflictDoNothing()
}

const createDatabase = async (): Promise<DatabaseHandle> => {
  const databaseUrl = process.env.DATABASE_URL?.trim()
  const normalizedUrl = databaseUrl?.toLowerCase()
  if (
    databaseUrl &&
    (normalizedUrl?.startsWith('postgres://') ||
      normalizedUrl?.startsWith('postgresql://'))
  ) {
    assertEncryptionKey()
    const database = createPostgresDatabase(databaseUrl)
    const handle: DatabaseHandle = { dialect: 'postgres', ...database }
    await initializeSchema(handle)
    return handle
  }
  if (databaseUrl) {
    throw new Error(
      'DATABASE_URL must be a PostgreSQL connection string or left empty for SQLite.',
    )
  }

  const dataDirectory = resolve(process.env.APP_DATA_DIR || './data')
  mkdirSync(dataDirectory, { recursive: true })
  const sqliteUrl = `file:${join(dataDirectory, 'localcrosspost.db')}`
  const database = createSqliteDatabase(sqliteUrl)
  const handle: DatabaseHandle = { dialect: 'sqlite', ...database }
  await initializeSchema(handle)
  return handle
}

export const getDatabase = () => {
  databasePromise ??= createDatabase()
  return databasePromise
}
