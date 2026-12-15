import { SecureStoragePlugin } from 'capacitor-secure-storage-plugin'
import type { IKeyValueStorage } from '@walletconnect/keyvaluestorage'
import { safeJsonParse, safeJsonStringify } from '@walletconnect/safe-json'
import { readSecret, removeSecret, writeSecret } from './secret-storage'

const PREFIX = 'localcrosspost.walletconnect.'

export const walletConnectStorage: IKeyValueStorage = {
    async getKeys() {
        const { value } = await SecureStoragePlugin.keys()
        return value.filter((key) => key.startsWith(PREFIX)).map((key) => key.slice(PREFIX.length))
    },
    async getEntries<T>() {
        const keys = await this.getKeys()
        const entries: [string, T][] = []
        for (const key of keys) {
            const value = await this.getItem<T>(key)
            if (value !== undefined) entries.push([key, value])
        }
        return entries
    },
    async getItem<T>(key: string) {
        const value = await readSecret(PREFIX + key)
        if (value === undefined) return undefined
        const parsed: unknown = safeJsonParse(value)
        if (!Array.isArray(parsed) || parsed.length !== 1) throw new Error('The saved WalletConnect value is unreadable.')
        return parsed[0] as T
    },
    async setItem<T>(key: string, value: T) {
        if (value === undefined) throw new Error('Cannot store an undefined WalletConnect value.')
        await writeSecret(PREFIX + key, safeJsonStringify([value]))
    },
    async removeItem(key: string) {
        await removeSecret(PREFIX + key)
    }
}
