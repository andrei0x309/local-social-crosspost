import { onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import type Sortable from 'sortablejs'

export const DEFAULT_CONNECTION_ORDER = ['x', 'threads', 'bsky', 'mastodon', 'farcaster', 'lens'] as const
export type ConnectionPlatform = typeof DEFAULT_CONNECTION_ORDER[number]
export const CONNECTION_LABELS: Record<ConnectionPlatform, string> = {
    x: 'X', threads: 'Threads', bsky: 'Bluesky', mastodon: 'Mastodon', farcaster: 'Farcaster', lens: 'Lens'
}
const storageKey = 'localcrosspost.connection-order'

export const normalizeConnectionOrder = (value: unknown): ConnectionPlatform[] => {
    if (!Array.isArray(value)) return [...DEFAULT_CONNECTION_ORDER]
    const saved = value.filter((item): item is ConnectionPlatform =>
        typeof item === 'string' && DEFAULT_CONNECTION_ORDER.some((platform) => platform === item))
    return [...new Set([...saved, ...DEFAULT_CONNECTION_ORDER])]
}

export const useConnectionOrder = (container: Ref<HTMLElement | null>) => {
    const order = ref<ConnectionPlatform[]>([...DEFAULT_CONNECTION_ORDER])
    const orderError = ref('')
    let sortable: Sortable | undefined
    let mounted = false
    let SortableClass: typeof Sortable | undefined

    const save = () => {
        try {
            localStorage.setItem(storageKey, JSON.stringify(order.value))
            orderError.value = ''
        } catch {
            orderError.value = 'Could not save the connection order on this device.'
        }
    }
    const move = (from: number, to: number) => {
        if (from < 0 || to < 0 || from >= order.value.length || to >= order.value.length || from === to) return
        const next = [...order.value]
        const [item] = next.splice(from, 1)
        if (!item) return
        next.splice(to, 0, item)
        order.value = next
        save()
    }
    const keyboardMove = (platform: ConnectionPlatform, event: KeyboardEvent) => {
        const delta = event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1
            : event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : 0
        if (!delta) return
        event.preventDefault()
        const index = order.value.indexOf(platform)
        move(index, index + delta)
    }
    const attach = () => {
        sortable?.destroy()
        sortable = undefined
        if (!mounted || !container.value || !SortableClass) return
        sortable = SortableClass.create(container.value, {
            handle: '.connection-drag-handle',
            animation: 150,
            onEnd(event) {
                if (event.oldIndex === undefined || event.newIndex === undefined || event.oldIndex === event.newIndex) return
                const children = event.from.children
                const reference = event.newIndex > event.oldIndex ? children[event.oldIndex] : children[event.oldIndex + 1]
                event.from.insertBefore(event.item, reference ?? null)
                move(event.oldIndex, event.newIndex)
            }
        })
    }
    watch(container, attach, { flush: 'post' })
    onMounted(async () => {
        mounted = true
        try {
            const stored = localStorage.getItem(storageKey)
            if (stored) order.value = normalizeConnectionOrder(JSON.parse(stored))
        } catch {
            orderError.value = 'Could not read the saved connection order on this device.'
        }
        try {
            SortableClass = (await import('sortablejs')).default
            attach()
        } catch {
            orderError.value = 'Drag-to-reorder is unavailable. Use the arrow keys on a reorder button.'
        }
    })
    onUnmounted(() => { mounted = false; sortable?.destroy() })
    return { order, orderError, keyboardMove }
}
