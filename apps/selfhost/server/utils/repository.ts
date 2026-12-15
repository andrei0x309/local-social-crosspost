import { and, eq, gt, lt } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import * as sqliteSchema from '../db/schema/sqlite'
import * as postgresSchema from '../db/schema/postgres'
import { getDatabase } from './db'

export interface UserRow {
  id: string
  username: string
  passwordHash: string
  role: string
  createdAt: string
}

export interface ConnectionRow {
  id: string
  userId: string
  platform: string
  encryptedSecret: string
  metadata: string
  updatedAt: string
}

export const getRegistrationState = async () => {
  const database = await getDatabase()
  const row = database.dialect === 'sqlite'
    ? (await database.db.select().from(sqliteSchema.settings)
      .where(eq(sqliteSchema.settings.key, 'registration_open')).limit(1))[0]
    : (await database.db.select().from(postgresSchema.settings)
      .where(eq(postgresSchema.settings.key, 'registration_open')).limit(1))[0]
  return row?.value === 'true'
}

export const findUserByUsername = async (username: string): Promise<UserRow | undefined> => {
  const database = await getDatabase()
  return database.dialect === 'sqlite'
    ? (await database.db.select().from(sqliteSchema.users)
      .where(eq(sqliteSchema.users.username, username)).limit(1))[0]
    : (await database.db.select().from(postgresSchema.users)
      .where(eq(postgresSchema.users.username, username)).limit(1))[0]
}

export const createInitialAdmin = async (username: string, passwordHash: string) => {
  const database = await getDatabase()
  const user = {
    id: randomUUID(),
    username,
    passwordHash,
    role: 'admin',
    createdAt: new Date().toISOString()
  } as const

  if (database.dialect === 'sqlite') {
    return database.db.transaction(async (transaction) => {
      const claim = await transaction.update(sqliteSchema.settings)
        .set({ value: 'false' })
        .where(and(
          eq(sqliteSchema.settings.key, 'registration_open'),
          eq(sqliteSchema.settings.value, 'true')
        ))
        .returning({ key: sqliteSchema.settings.key })
      if (!claim.length) return undefined
      return (await transaction.insert(sqliteSchema.users).values(user).returning())[0]
    })
  }

  return database.db.transaction(async (transaction) => {
    const claim = await transaction.update(postgresSchema.settings)
      .set({ value: 'false' })
      .where(and(
        eq(postgresSchema.settings.key, 'registration_open'),
        eq(postgresSchema.settings.value, 'true')
      ))
      .returning({ key: postgresSchema.settings.key })
    if (!claim.length) return undefined
    return (await transaction.insert(postgresSchema.users).values(user).returning())[0]
  })
}

export const createUser = async (username: string, passwordHash: string): Promise<UserRow> => {
  const database = await getDatabase()
  const user = {
    id: randomUUID(),
    username,
    passwordHash,
    role: 'user',
    createdAt: new Date().toISOString()
  } as const
  const result = database.dialect === 'sqlite'
    ? await database.db.insert(sqliteSchema.users).values(user).returning()
    : await database.db.insert(postgresSchema.users).values(user).returning()
  return result[0]!
}

export const listUsers = async () => {
  const database = await getDatabase()
  const rows = database.dialect === 'sqlite'
    ? await database.db.select({
      id: sqliteSchema.users.id,
      username: sqliteSchema.users.username,
      role: sqliteSchema.users.role,
      createdAt: sqliteSchema.users.createdAt
    }).from(sqliteSchema.users).orderBy(sqliteSchema.users.createdAt)
    : await database.db.select({
      id: postgresSchema.users.id,
      username: postgresSchema.users.username,
      role: postgresSchema.users.role,
      createdAt: postgresSchema.users.createdAt
    }).from(postgresSchema.users).orderBy(postgresSchema.users.createdAt)
  return rows
}

export const createSession = async (userId: string, tokenHash: string, expiresAt: string) => {
  const database = await getDatabase()
  const session = { id: randomUUID(), userId, tokenHash, expiresAt }
  if (database.dialect === 'sqlite') {
    await database.db.insert(sqliteSchema.sessions).values(session)
    await database.db.delete(sqliteSchema.sessions)
      .where(lt(sqliteSchema.sessions.expiresAt, new Date().toISOString()))
    return
  }
  await database.db.insert(postgresSchema.sessions).values(session)
  await database.db.delete(postgresSchema.sessions)
    .where(lt(postgresSchema.sessions.expiresAt, new Date().toISOString()))
}

export const findSessionUser = async (tokenHash: string) => {
  const database = await getDatabase()
  if (database.dialect === 'sqlite') {
    const session = (await database.db.select().from(sqliteSchema.sessions)
      .where(and(
        eq(sqliteSchema.sessions.tokenHash, tokenHash),
        gt(sqliteSchema.sessions.expiresAt, new Date().toISOString())
      )).limit(1))[0]
    if (!session) return undefined
    return (await database.db.select({
      id: sqliteSchema.users.id,
      username: sqliteSchema.users.username,
      role: sqliteSchema.users.role,
      createdAt: sqliteSchema.users.createdAt
    }).from(sqliteSchema.users).where(eq(sqliteSchema.users.id, session.userId)).limit(1))[0]
  }

  const session = (await database.db.select().from(postgresSchema.sessions)
    .where(and(
      eq(postgresSchema.sessions.tokenHash, tokenHash),
      gt(postgresSchema.sessions.expiresAt, new Date().toISOString())
    )).limit(1))[0]
  if (!session) return undefined
  return (await database.db.select({
    id: postgresSchema.users.id,
    username: postgresSchema.users.username,
    role: postgresSchema.users.role,
    createdAt: postgresSchema.users.createdAt
  }).from(postgresSchema.users).where(eq(postgresSchema.users.id, session.userId)).limit(1))[0]
}

export const deleteSession = async (tokenHash: string) => {
  const database = await getDatabase()
  if (database.dialect === 'sqlite') {
    await database.db.delete(sqliteSchema.sessions)
      .where(eq(sqliteSchema.sessions.tokenHash, tokenHash))
    return
  }
  await database.db.delete(postgresSchema.sessions)
    .where(eq(postgresSchema.sessions.tokenHash, tokenHash))
}

export const getConnection = async (userId: string, platform: string): Promise<ConnectionRow | undefined> => {
  const database = await getDatabase()
  return database.dialect === 'sqlite'
    ? (await database.db.select().from(sqliteSchema.connections)
      .where(and(
        eq(sqliteSchema.connections.userId, userId),
        eq(sqliteSchema.connections.platform, platform)
      )).limit(1))[0]
    : (await database.db.select().from(postgresSchema.connections)
      .where(and(
        eq(postgresSchema.connections.userId, userId),
        eq(postgresSchema.connections.platform, platform)
      )).limit(1))[0]
}

export const listConnections = async (userId: string): Promise<ConnectionRow[]> => {
  const database = await getDatabase()
  return database.dialect === 'sqlite'
    ? database.db.select().from(sqliteSchema.connections)
      .where(eq(sqliteSchema.connections.userId, userId))
    : database.db.select().from(postgresSchema.connections)
      .where(eq(postgresSchema.connections.userId, userId))
}

export const saveConnection = async ({
  userId,
  platform,
  encryptedSecret,
  metadata
}: {
  userId: string
  platform: string
  encryptedSecret: string
  metadata: unknown
}) => {
  const database = await getDatabase()
  const values = {
    id: randomUUID(),
    userId,
    platform,
    encryptedSecret,
    metadata: JSON.stringify(metadata),
    updatedAt: new Date().toISOString()
  }
  const update = {
    encryptedSecret: values.encryptedSecret,
    metadata: values.metadata,
    updatedAt: values.updatedAt
  }
  if (database.dialect === 'sqlite') {
    await database.db.insert(sqliteSchema.connections).values(values)
      .onConflictDoUpdate({
        target: [sqliteSchema.connections.userId, sqliteSchema.connections.platform],
        set: update
      })
    return
  }
  await database.db.insert(postgresSchema.connections).values(values)
    .onConflictDoUpdate({
      target: [postgresSchema.connections.userId, postgresSchema.connections.platform],
      set: update
    })
}

export const deleteConnection = async (userId: string, platform: string) => {
  const database = await getDatabase()
  if (database.dialect === 'sqlite') {
    await database.db.delete(sqliteSchema.connections)
      .where(and(
        eq(sqliteSchema.connections.userId, userId),
        eq(sqliteSchema.connections.platform, platform)
      ))
    return
  }
  await database.db.delete(postgresSchema.connections)
    .where(and(
      eq(postgresSchema.connections.userId, userId),
      eq(postgresSchema.connections.platform, platform)
    ))
}
