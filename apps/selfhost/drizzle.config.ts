import { resolve } from 'node:path'
import { defineConfig } from 'drizzle-kit'

const databaseUrl = process.env.DATABASE_URL?.trim()
const normalizedUrl = databaseUrl?.toLowerCase()
const usePostgres =
  normalizedUrl?.startsWith('postgres://') ||
  normalizedUrl?.startsWith('postgresql://')
const dataDirectory = resolve(process.env.APP_DATA_DIR || './data')

if (databaseUrl && !usePostgres) {
  throw new Error(
    'DATABASE_URL must be a PostgreSQL connection string or left empty for SQLite.',
  )
}

export default defineConfig(
  usePostgres && databaseUrl
    ? {
        dialect: 'postgresql',
        schema: './server/db/schema/postgres.ts',
        out: './server/db/migrations/postgres',
        dbCredentials: { url: databaseUrl },
      }
    : {
        dialect: 'sqlite',
        schema: './server/db/schema/sqlite.ts',
        out: './server/db/migrations/sqlite',
        dbCredentials: {
          url: `file:${resolve(dataDirectory, 'localcrosspost.db')}`,
        },
      },
)
