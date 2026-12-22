import { SecureStoragePlugin } from 'capacitor-secure-storage-plugin'

const pending = new Map<string, Promise<void>>()

const serial = async <T>(
  key: string,
  operation: () => Promise<T>,
): Promise<T> => {
  const previous = pending.get(key) ?? Promise.resolve()
  const result = previous.then(operation)
  const settled = result.then(
    () => undefined,
    () => undefined,
  )
  pending.set(key, settled)
  try {
    return await result
  } finally {
    if (pending.get(key) === settled) pending.delete(key)
  }
}

const encode = (value: string) =>
  JSON.stringify(value).replace(
    /[\u0080-\uffff]/g,
    (character) =>
      `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
  )

const saveVerified = async (key: string, value: string) => {
  const encoded = encode(value)
  await SecureStoragePlugin.set({ key, value: encoded })
  const saved = await SecureStoragePlugin.get({ key })
  if (saved.value !== encoded)
    throw new Error(`Could not verify the saved ${key}.`)
}

export const readSecret = (key: string) =>
  serial(key, async () => {
    const { value: keys } = await SecureStoragePlugin.keys()
    if (keys.includes(key)) {
      const { value } = await SecureStoragePlugin.get({ key })
      const decoded: unknown = JSON.parse(value)
      if (typeof decoded !== 'string')
        throw new Error(`The saved ${key} is unreadable.`)
      return decoded
    }
    return undefined
  })

export const writeSecret = (key: string, value: string) =>
  serial(key, async () => {
    await saveVerified(key, value)
  })

export const removeSecret = (key: string) =>
  serial(key, async () => {
    const { value: keys } = await SecureStoragePlugin.keys()
    if (keys.includes(key)) await SecureStoragePlugin.remove({ key })
  })
