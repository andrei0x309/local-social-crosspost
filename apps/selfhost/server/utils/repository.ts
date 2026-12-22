import { and, eq, exists, gt, like, lt, lte, ne, or, sql } from 'drizzle-orm'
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
  const row =
    database.dialect === 'sqlite'
      ? (
          await database.db
            .select()
            .from(sqliteSchema.settings)
            .where(eq(sqliteSchema.settings.key, 'registration_open'))
            .limit(1)
        )[0]
      : (
          await database.db
            .select()
            .from(postgresSchema.settings)
            .where(eq(postgresSchema.settings.key, 'registration_open'))
            .limit(1)
        )[0]
  return row?.value === 'true'
}

export const getApiPrefix = async () => {
  const database = await getDatabase()
  const row =
    database.dialect === 'sqlite'
      ? (
          await database.db
            .select()
            .from(sqliteSchema.settings)
            .where(eq(sqliteSchema.settings.key, 'api_prefix'))
            .limit(1)
        )[0]
      : (
          await database.db
            .select()
            .from(postgresSchema.settings)
            .where(eq(postgresSchema.settings.key, 'api_prefix'))
            .limit(1)
        )[0]
  return row?.value || ''
}

export const saveApiPrefix = async (value: string) => {
  const database = await getDatabase()
  const setting = { key: 'api_prefix', value }
  if (database.dialect === 'sqlite') {
    await database.db
      .insert(sqliteSchema.settings)
      .values(setting)
      .onConflictDoUpdate({ target: sqliteSchema.settings.key, set: { value } })
  } else {
    await database.db
      .insert(postgresSchema.settings)
      .values(setting)
      .onConflictDoUpdate({
        target: postgresSchema.settings.key,
        set: { value },
      })
  }
}

export const findUserByUsername = async (
  username: string,
): Promise<UserRow | undefined> => {
  const database = await getDatabase()
  return database.dialect === 'sqlite'
    ? (
        await database.db
          .select()
          .from(sqliteSchema.users)
          .where(eq(sqliteSchema.users.username, username))
          .limit(1)
      )[0]
    : (
        await database.db
          .select()
          .from(postgresSchema.users)
          .where(eq(postgresSchema.users.username, username))
          .limit(1)
      )[0]
}

export const createInitialAdmin = async (
  username: string,
  passwordHash: string,
) => {
  const database = await getDatabase()
  const user = {
    id: randomUUID(),
    username,
    passwordHash,
    role: 'admin',
    createdAt: new Date().toISOString(),
  } as const

  if (database.dialect === 'sqlite') {
    return database.db.transaction(async (transaction) => {
      const claim = await transaction
        .update(sqliteSchema.settings)
        .set({ value: 'false' })
        .where(
          and(
            eq(sqliteSchema.settings.key, 'registration_open'),
            eq(sqliteSchema.settings.value, 'true'),
          ),
        )
        .returning({ key: sqliteSchema.settings.key })
      if (!claim.length) return undefined
      return (
        await transaction.insert(sqliteSchema.users).values(user).returning()
      )[0]
    })
  }

  return database.db.transaction(async (transaction) => {
    const claim = await transaction
      .update(postgresSchema.settings)
      .set({ value: 'false' })
      .where(
        and(
          eq(postgresSchema.settings.key, 'registration_open'),
          eq(postgresSchema.settings.value, 'true'),
        ),
      )
      .returning({ key: postgresSchema.settings.key })
    if (!claim.length) return undefined
    return (
      await transaction.insert(postgresSchema.users).values(user).returning()
    )[0]
  })
}

export const createUser = async (
  username: string,
  passwordHash: string,
  role: 'user' | 'demo' = 'user',
): Promise<UserRow> => {
  const database = await getDatabase()
  const user = {
    id: randomUUID(),
    username,
    passwordHash,
    role,
    createdAt: new Date().toISOString(),
  } as const
  const result =
    database.dialect === 'sqlite'
      ? await database.db.insert(sqliteSchema.users).values(user).returning()
      : await database.db.insert(postgresSchema.users).values(user).returning()
  const created = result[0]
  if (!created) throw new Error('Failed to create user.')
  return created
}

export const listUsers = async () => {
  const database = await getDatabase()
  const rows =
    database.dialect === 'sqlite'
      ? await database.db
          .select({
            id: sqliteSchema.users.id,
            username: sqliteSchema.users.username,
            role: sqliteSchema.users.role,
            createdAt: sqliteSchema.users.createdAt,
          })
          .from(sqliteSchema.users)
          .orderBy(sqliteSchema.users.createdAt)
      : await database.db
          .select({
            id: postgresSchema.users.id,
            username: postgresSchema.users.username,
            role: postgresSchema.users.role,
            createdAt: postgresSchema.users.createdAt,
          })
          .from(postgresSchema.users)
          .orderBy(postgresSchema.users.createdAt)
  return rows
}

export const createSession = async (
  userId: string,
  tokenHash: string,
  expiresAt: string,
) => {
  const database = await getDatabase()
  const session = { id: randomUUID(), userId, tokenHash, expiresAt }
  if (database.dialect === 'sqlite') {
    await database.db.insert(sqliteSchema.sessions).values(session)
    await database.db
      .delete(sqliteSchema.sessions)
      .where(lt(sqliteSchema.sessions.expiresAt, new Date().toISOString()))
    return
  }
  await database.db.insert(postgresSchema.sessions).values(session)
  await database.db
    .delete(postgresSchema.sessions)
    .where(lt(postgresSchema.sessions.expiresAt, new Date().toISOString()))
}

export const findSessionUser = async (tokenHash: string) => {
  const database = await getDatabase()
  if (database.dialect === 'sqlite') {
    const session = (
      await database.db
        .select()
        .from(sqliteSchema.sessions)
        .where(
          and(
            eq(sqliteSchema.sessions.tokenHash, tokenHash),
            gt(sqliteSchema.sessions.expiresAt, new Date().toISOString()),
          ),
        )
        .limit(1)
    )[0]
    if (!session) return undefined
    return (
      await database.db
        .select({
          id: sqliteSchema.users.id,
          username: sqliteSchema.users.username,
          role: sqliteSchema.users.role,
          createdAt: sqliteSchema.users.createdAt,
        })
        .from(sqliteSchema.users)
        .where(eq(sqliteSchema.users.id, session.userId))
        .limit(1)
    )[0]
  }

  const session = (
    await database.db
      .select()
      .from(postgresSchema.sessions)
      .where(
        and(
          eq(postgresSchema.sessions.tokenHash, tokenHash),
          gt(postgresSchema.sessions.expiresAt, new Date().toISOString()),
        ),
      )
      .limit(1)
  )[0]
  if (!session) return undefined
  return (
    await database.db
      .select({
        id: postgresSchema.users.id,
        username: postgresSchema.users.username,
        role: postgresSchema.users.role,
        createdAt: postgresSchema.users.createdAt,
      })
      .from(postgresSchema.users)
      .where(eq(postgresSchema.users.id, session.userId))
      .limit(1)
  )[0]
}

export const deleteSession = async (tokenHash: string) => {
  const database = await getDatabase()
  if (database.dialect === 'sqlite') {
    await database.db
      .delete(sqliteSchema.sessions)
      .where(eq(sqliteSchema.sessions.tokenHash, tokenHash))
    return
  }
  await database.db
    .delete(postgresSchema.sessions)
    .where(eq(postgresSchema.sessions.tokenHash, tokenHash))
}

export const getConnection = async (
  userId: string,
  platform: string,
): Promise<ConnectionRow | undefined> => {
  const database = await getDatabase()
  return database.dialect === 'sqlite'
    ? (
        await database.db
          .select()
          .from(sqliteSchema.connections)
          .where(
            and(
              eq(sqliteSchema.connections.userId, userId),
              eq(sqliteSchema.connections.platform, platform),
            ),
          )
          .limit(1)
      )[0]
    : (
        await database.db
          .select()
          .from(postgresSchema.connections)
          .where(
            and(
              eq(postgresSchema.connections.userId, userId),
              eq(postgresSchema.connections.platform, platform),
            ),
          )
          .limit(1)
      )[0]
}

export const listConnections = async (
  userId: string,
): Promise<ConnectionRow[]> => {
  const database = await getDatabase()
  return database.dialect === 'sqlite'
    ? database.db
        .select()
        .from(sqliteSchema.connections)
        .where(eq(sqliteSchema.connections.userId, userId))
    : database.db
        .select()
        .from(postgresSchema.connections)
        .where(eq(postgresSchema.connections.userId, userId))
}

export const claimCredentialRefresh = async (now = new Date()) => {
  const database = await getDatabase()
  const values = { key: 'credential-refresh:global', value: now.toISOString() }
  const cutoff = new Date(now.getTime() - 5 * 60 * 1000).toISOString()
  const rows =
    database.dialect === 'sqlite'
      ? await database.db
          .insert(sqliteSchema.settings)
          .values(values)
          .onConflictDoUpdate({
            target: sqliteSchema.settings.key,
            set: { value: values.value },
            setWhere: lte(sqliteSchema.settings.value, cutoff),
          })
          .returning({ key: sqliteSchema.settings.key })
      : await database.db
          .insert(postgresSchema.settings)
          .values(values)
          .onConflictDoUpdate({
            target: postgresSchema.settings.key,
            set: { value: values.value },
            setWhere: lte(postgresSchema.settings.value, cutoff),
          })
          .returning({ key: postgresSchema.settings.key })
  return rows.length > 0
}

export const claimRefreshAccounts = async (now = new Date()) => {
  const database = await getDatabase()
  const timestamp = now.toISOString()
  if (database.dialect === 'sqlite') {
    return database.db.transaction(async (transaction) => {
      const { users, connections, settings } = sqliteSchema
      const eligible = transaction
        .select({ id: connections.id })
        .from(connections)
        .where(
          and(
            eq(connections.userId, users.id),
            or(
              eq(connections.platform, 'lens'),
              and(
                eq(connections.platform, 'threads'),
                like(connections.metadata, '%"mode":"direct"%'),
              ),
            ),
          ),
        )
      const accounts = await transaction
        .select({ id: users.id })
        .from(users)
        .leftJoin(
          settings,
          eq(settings.key, sql`'credential-refresh:' || ${users.id}`),
        )
        .where(and(ne(users.role, 'demo'), exists(eligible)))
        .orderBy(
          sql`coalesce(${settings.value}, '')`,
          users.createdAt,
          users.id,
        )
        .limit(3)
      for (const account of accounts) {
        await transaction
          .insert(settings)
          .values({ key: `credential-refresh:${account.id}`, value: timestamp })
          .onConflictDoUpdate({
            target: settings.key,
            set: { value: timestamp },
          })
      }
      return accounts
    })
  }
  return database.db.transaction(async (transaction) => {
    const { users, connections, settings } = postgresSchema
    const eligible = transaction
      .select({ id: connections.id })
      .from(connections)
      .where(
        and(
          eq(connections.userId, users.id),
          or(
            eq(connections.platform, 'lens'),
            and(
              eq(connections.platform, 'threads'),
              like(connections.metadata, '%"mode":"direct"%'),
            ),
          ),
        ),
      )
    const accounts = await transaction
      .select({ id: users.id })
      .from(users)
      .leftJoin(
        settings,
        eq(settings.key, sql`'credential-refresh:' || ${users.id}`),
      )
      .where(and(ne(users.role, 'demo'), exists(eligible)))
      .orderBy(sql`coalesce(${settings.value}, '')`, users.createdAt, users.id)
      .limit(3)
    for (const account of accounts) {
      await transaction
        .insert(settings)
        .values({ key: `credential-refresh:${account.id}`, value: timestamp })
        .onConflictDoUpdate({ target: settings.key, set: { value: timestamp } })
    }
    return accounts
  })
}

export const replaceConnectionSecret = async (
  connection: ConnectionRow,
  encryptedSecret: string,
) => {
  const database = await getDatabase()
  const update = { encryptedSecret, updatedAt: new Date().toISOString() }
  const rows =
    database.dialect === 'sqlite'
      ? await database.db
          .update(sqliteSchema.connections)
          .set(update)
          .where(
            and(
              eq(sqliteSchema.connections.id, connection.id),
              eq(
                sqliteSchema.connections.encryptedSecret,
                connection.encryptedSecret,
              ),
            ),
          )
          .returning({ id: sqliteSchema.connections.id })
      : await database.db
          .update(postgresSchema.connections)
          .set(update)
          .where(
            and(
              eq(postgresSchema.connections.id, connection.id),
              eq(
                postgresSchema.connections.encryptedSecret,
                connection.encryptedSecret,
              ),
            ),
          )
          .returning({ id: postgresSchema.connections.id })
  return rows.length > 0
}

export const saveConnection = async ({
  userId,
  platform,
  encryptedSecret,
  metadata,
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
    updatedAt: new Date().toISOString(),
  }
  const update = {
    encryptedSecret: values.encryptedSecret,
    metadata: values.metadata,
    updatedAt: values.updatedAt,
  }
  if (database.dialect === 'sqlite') {
    await database.db
      .insert(sqliteSchema.connections)
      .values(values)
      .onConflictDoUpdate({
        target: [
          sqliteSchema.connections.userId,
          sqliteSchema.connections.platform,
        ],
        set: update,
      })
    return
  }
  await database.db
    .insert(postgresSchema.connections)
    .values(values)
    .onConflictDoUpdate({
      target: [
        postgresSchema.connections.userId,
        postgresSchema.connections.platform,
      ],
      set: update,
    })
}

export const deleteConnection = async (userId: string, platform: string) => {
  const database = await getDatabase()
  if (database.dialect === 'sqlite') {
    await database.db
      .delete(sqliteSchema.connections)
      .where(
        and(
          eq(sqliteSchema.connections.userId, userId),
          eq(sqliteSchema.connections.platform, platform),
        ),
      )
    return
  }
  await database.db
    .delete(postgresSchema.connections)
    .where(
      and(
        eq(postgresSchema.connections.userId, userId),
        eq(postgresSchema.connections.platform, platform),
      ),
    )
}

export const getUserPreference = async (userId: string) => {
  const database = await getDatabase()
  const key = `posting-preference:${userId}`
  const row =
    database.dialect === 'sqlite'
      ? (
          await database.db
            .select()
            .from(sqliteSchema.settings)
            .where(eq(sqliteSchema.settings.key, key))
            .limit(1)
        )[0]
      : (
          await database.db
            .select()
            .from(postgresSchema.settings)
            .where(eq(postgresSchema.settings.key, key))
            .limit(1)
        )[0]
  return row
    ? (JSON.parse(row.value) as {
        retainPlatforms: boolean
        platforms: string[]
      })
    : { retainPlatforms: false, platforms: [] }
}

export const saveUserPreference = async (
  userId: string,
  preference: { retainPlatforms: boolean; platforms: string[] },
) => {
  const database = await getDatabase()
  const values = {
    key: `posting-preference:${userId}`,
    value: JSON.stringify(preference),
  }
  if (database.dialect === 'sqlite') {
    await database.db
      .insert(sqliteSchema.settings)
      .values(values)
      .onConflictDoUpdate({
        target: sqliteSchema.settings.key,
        set: { value: values.value },
      })
  } else {
    await database.db
      .insert(postgresSchema.settings)
      .values(values)
      .onConflictDoUpdate({
        target: postgresSchema.settings.key,
        set: { value: values.value },
      })
  }
}

export const createApiToken = async (
  userId: string,
  name: string,
  tokenHash: string,
) => {
  const database = await getDatabase()
  const token = {
    id: randomUUID(),
    userId,
    name,
    tokenHash,
    createdAt: new Date().toISOString(),
  }
  if (database.dialect === 'sqlite')
    await database.db.insert(sqliteSchema.apiTokens).values(token)
  else await database.db.insert(postgresSchema.apiTokens).values(token)
  return { id: token.id, name: token.name, createdAt: token.createdAt }
}

export const listApiTokens = async (userId: string) => {
  const database = await getDatabase()
  return database.dialect === 'sqlite'
    ? database.db
        .select({
          id: sqliteSchema.apiTokens.id,
          name: sqliteSchema.apiTokens.name,
          createdAt: sqliteSchema.apiTokens.createdAt,
        })
        .from(sqliteSchema.apiTokens)
        .where(eq(sqliteSchema.apiTokens.userId, userId))
    : database.db
        .select({
          id: postgresSchema.apiTokens.id,
          name: postgresSchema.apiTokens.name,
          createdAt: postgresSchema.apiTokens.createdAt,
        })
        .from(postgresSchema.apiTokens)
        .where(eq(postgresSchema.apiTokens.userId, userId))
}

export const deleteApiToken = async (userId: string, id: string) => {
  const database = await getDatabase()
  if (database.dialect === 'sqlite') {
    await database.db
      .delete(sqliteSchema.apiTokens)
      .where(
        and(
          eq(sqliteSchema.apiTokens.userId, userId),
          eq(sqliteSchema.apiTokens.id, id),
        ),
      )
  } else {
    await database.db
      .delete(postgresSchema.apiTokens)
      .where(
        and(
          eq(postgresSchema.apiTokens.userId, userId),
          eq(postgresSchema.apiTokens.id, id),
        ),
      )
  }
}

export const findApiTokenUser = async (tokenHash: string) => {
  const database = await getDatabase()
  if (database.dialect === 'sqlite') {
    return (
      await database.db
        .select({
          id: sqliteSchema.users.id,
          username: sqliteSchema.users.username,
          role: sqliteSchema.users.role,
          createdAt: sqliteSchema.users.createdAt,
        })
        .from(sqliteSchema.apiTokens)
        .innerJoin(
          sqliteSchema.users,
          eq(sqliteSchema.users.id, sqliteSchema.apiTokens.userId),
        )
        .where(eq(sqliteSchema.apiTokens.tokenHash, tokenHash))
        .limit(1)
    )[0]
  }
  return (
    await database.db
      .select({
        id: postgresSchema.users.id,
        username: postgresSchema.users.username,
        role: postgresSchema.users.role,
        createdAt: postgresSchema.users.createdAt,
      })
      .from(postgresSchema.apiTokens)
      .innerJoin(
        postgresSchema.users,
        eq(postgresSchema.users.id, postgresSchema.apiTokens.userId),
      )
      .where(eq(postgresSchema.apiTokens.tokenHash, tokenHash))
      .limit(1)
  )[0]
}
