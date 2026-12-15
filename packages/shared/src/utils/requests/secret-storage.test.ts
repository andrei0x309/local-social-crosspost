import { afterEach, describe, expect, test } from 'bun:test'
import { readSecret, removeSecret, writeSecret } from './secret-storage'
import { walletConnectStorage } from './walletconnect-storage'

const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')

const createStorage = (failWrites = false) => {
    const values: Record<string, string> = {}
    Object.defineProperties(values, {
        getItem: { value: (key: string) => values[key] ?? null },
        setItem: { value: (key: string, value: string) => {
            if (failWrites) throw new Error('Storage write failed')
            values[key] = value
        } },
        removeItem: { value: (key: string) => { delete values[key] } }
    })
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: values })
    return values
}

afterEach(() => {
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage)
    else Reflect.deleteProperty(globalThis, 'localStorage')
})

describe('connection secret storage', () => {
    test('stores Unicode secrets and removes them on disconnect', async () => {
        const values = createStorage()
        values.old = 'token-🌍'
        expect(await readSecret('new')).toBeUndefined()
        await writeSecret('new', 'token-🌍')
        expect(await readSecret('new')).toBe('token-🌍')
        await writeSecret('new', 'updated')
        expect(await readSecret('new')).toBe('updated')
        await removeSecret('new')
        expect(await readSecret('new')).toBeUndefined()
        expect(values.old).toBe('token-🌍')
    })

    test('surfaces storage write failures', async () => {
        createStorage(true)
        await expect(writeSecret('new', 'secret')).rejects.toThrow('Storage write failed')
    })

    test('isolates WalletConnect sessions from provider credentials', async () => {
        createStorage()
        await writeSecret('provider', 'token')
        await walletConnectStorage.setItem('session', { topic: 'topic', key: 'secret', counter: 123n })
        expect(await walletConnectStorage.getKeys()).toEqual(['session'])
        expect(await walletConnectStorage.getEntries()).toEqual([['session', { topic: 'topic', key: 'secret', counter: 123n }]])
        await walletConnectStorage.removeItem('session')
        expect(await walletConnectStorage.getItem('session')).toBeUndefined()
        expect(await readSecret('provider')).toBe('token')
    })
})
