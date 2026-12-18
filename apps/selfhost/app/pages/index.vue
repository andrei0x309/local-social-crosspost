<script setup lang="ts">
import type { LensAccountChoices, LensAvailableAccount } from '../../../../packages/shared/src/utils/requests/lens'
import type { StorageProvider } from '../../../../packages/shared/src/utils/requests/object-storage'
import { bufferProfileUrl, profileUrl } from '../../../../packages/shared/src/utils/requests/profile-url'
import { createFarcasterAuthRequest, farcasterAuthMessage } from '../../../../packages/shared/src/utils/requests/farcaster-api'
import ConnectionOrderHandle from '../../../../packages/shared/src/components/ConnectionOrderHandle.vue'
import { CONNECTION_LABELS, useConnectionOrder } from '../../../../packages/shared/src/utils/connection-order'

type AuthUser = {
  id: string
  username: string
  role: string
}

type UserSummary = AuthUser & {
  createdAt: string
}

type ConnectionSummary = {
  id: string
  platform: string
  updatedAt: string
  metadata: {
    handle?: string
    did?: string
    accountAddress?: string
    walletAddress?: string
    accountHandle?: string
    accountName?: string
    accountAvatarUrl?: string
    channels?: Array<{
      id: string
      name: string
      displayName?: string | null
      externalLink?: string | null
      organizationId: string
    }>
    selectedChannelId?: string
    channelsCachedAt?: number
    mode?: 'direct' | 'buffer'
    username?: string
    instance?: string
    profileUrl?: string
    fid?: number
    provider?: StorageProvider
    bucket?: string
  }
}

const { data: authState, refresh: refreshAuth } = await useFetch<{
  registrationOpen: boolean
  user: AuthUser | null
}>('/api/auth/state')
const { data: connections, status: connectionsStatus, refresh: refreshConnections } = await useFetch<ConnectionSummary[]>('/api/connections', {
  immediate: false,
  watch: false
})

const authMode = ref<'login' | 'register'>('login')
const connectionList = ref<HTMLElement | null>(null)
const { order: connectionOrder, orderError, keyboardMove } = useConnectionOrder(connectionList)
const authForm = reactive({ username: '', password: '' })
const authError = ref('')
const authBusy = ref(false)
const activeTab = ref<'connections' | 'compose'>('connections')
const adminForm = reactive({ username: '', password: '' })
const adminError = ref('')
const adminBusy = ref(false)
const blueskyForm = reactive({ identifier: '', appPassword: '' })
const bufferApiKey = ref('')
const threadsMode = ref<'direct' | 'buffer'>('direct')
const threadsCredential = ref('')
const farcasterToken = ref('')
const mastodonForm = reactive({ instance: '', token: '', code: '' })
const mastodonPending = ref<{ authorizationUrl: string; state: string }>()
const storageForm = reactive({ provider: 'r2' as StorageProvider, endpoint: '', region: 'auto', bucket: '', accessKeyId: '', secretAccessKey: '' })
const lensChoices = ref<LensAccountChoices>()
const lensError = ref('')
const connectionError = ref('')
const connectionBusy = ref('')
const postText = ref('')
const mediaFiles = ref<File[]>([])
const selectedPlatforms = ref<string[]>([])
const postBusy = ref(false)
const postError = ref('')
const postResults = ref<Array<{ platform: string; ok: boolean; error?: string; post?: { uri?: string; id?: string; hash?: string; warning?: string } }>>([])
const { data: users, refresh: refreshUsers } = await useFetch<UserSummary[]>('/api/admin/users', {
  immediate: false,
  watch: false
})

watchEffect(() => {
  if (authState.value?.registrationOpen) authMode.value = 'register'
})

const isConnected = (platform: string) =>
  connections.value?.some((connection) => connection.platform === platform) ?? false

const connectionFor = (platform: string) =>
  connections.value?.find((connection) => connection.platform === platform)

const connectedProfileUrl = (platform: 'bsky' | 'lens' | 'buffer' | 'threads' | 'farcaster' | 'mastodon') => {
  const metadata = connectionFor(platform)?.metadata
  if (!metadata) return undefined
  if (platform === 'bsky') return profileUrl('bsky', metadata.did || metadata.handle)
  if (platform === 'lens') return profileUrl('lens', metadata.accountHandle)
  if (platform === 'mastodon' && metadata.instance && metadata.username && /^[a-z0-9_]+$/i.test(metadata.username)) {
    try {
      const url = new URL(metadata.instance)
      if (url.protocol === 'https:' && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash) {
        return `${url.origin}/@${metadata.username}`
      }
    } catch { return undefined }
  }
  if (platform === 'farcaster') return profileUrl('farcaster', metadata.username)
  if (platform === 'threads' && metadata.mode === 'direct') return profileUrl('threads', metadata.username)
  const channel = metadata.channels?.find(({ id }) => id === metadata.selectedChannelId)
  return bufferProfileUrl(platform === 'buffer' ? 'x' : 'threads', channel)
}

watch(() => authState.value?.user?.id, (userId) => {
  if (userId) void refreshConnections()
  else connections.value = undefined
})
onMounted(() => {
  if (authState.value?.user) void refreshConnections()
})

const submitAuth = async () => {
  authBusy.value = true
  authError.value = ''
  try {
    await $fetch(`/api/auth/${authMode.value}`, {
      method: 'POST',
      body: authForm
    })
    authForm.password = ''
    await refreshAuth()
  } catch (error) {
    authError.value = error instanceof Error ? error.message : 'Unable to sign in.'
  } finally {
    authBusy.value = false
  }
}

const connectBluesky = async () => {
  connectionBusy.value = 'bsky'
  connectionError.value = ''
  try {
    await $fetch('/api/connections/bsky', { method: 'POST', body: blueskyForm })
    blueskyForm.appPassword = ''
    await refreshConnections()
  } catch (error) {
    connectionError.value = error instanceof Error ? error.message : 'Unable to connect Bluesky.'
  } finally {
    connectionBusy.value = ''
  }
}

const connectBuffer = async () => {
  connectionBusy.value = 'buffer'
  connectionError.value = ''
  try {
    await $fetch('/api/connections/buffer', { method: 'POST', body: { apiKey: bufferApiKey.value } })
    bufferApiKey.value = ''
    await refreshConnections()
  } catch (error) {
    connectionError.value = error instanceof Error ? error.message : 'Unable to connect Buffer.'
  } finally {
    connectionBusy.value = ''
  }
}

const connectThreads = async () => {
  connectionBusy.value = 'threads'
  connectionError.value = ''
  try {
    await $fetch('/api/connections/threads', { method: 'POST', body: { mode: threadsMode.value, credential: threadsCredential.value } })
    threadsCredential.value = ''
    await refreshConnections()
  } catch (error) {
    connectionError.value = error instanceof Error ? error.message : 'Unable to connect Threads.'
  } finally {
    connectionBusy.value = ''
  }
}

const connectFarcaster = async (wallet: boolean) => {
  connectionBusy.value = 'farcaster'
  connectionError.value = ''
  try {
    let body: { token: string } | { authRequest: ReturnType<typeof createFarcasterAuthRequest>; signature: string }
    if (wallet) {
      const authRequest = createFarcasterAuthRequest()
      const { signWalletMessage } = await import('../../../../packages/shared/src/utils/requests/lens')
      const signature = await signWalletMessage(farcasterAuthMessage(authRequest))
      body = { authRequest, signature }
    } else {
      body = { token: farcasterToken.value }
    }
    await $fetch('/api/connections/farcaster', { method: 'POST', body })
    farcasterToken.value = ''
    await refreshConnections()
  } catch (error) {
    connectionError.value = error instanceof Error ? error.message : 'Unable to connect Farcaster.'
  } finally {
    connectionBusy.value = ''
  }
}

const connectMastodon = async () => {
  connectionBusy.value = 'mastodon'
  connectionError.value = ''
  try {
    await $fetch('/api/connections/mastodon', { method: 'POST', body: { instance: mastodonForm.instance, token: mastodonForm.token } })
    mastodonForm.token = ''
    await refreshConnections()
  } catch (error) {
    connectionError.value = error instanceof Error ? error.message : 'Unable to connect Mastodon.'
  } finally { connectionBusy.value = '' }
}

const beginMastodon = async () => {
  connectionBusy.value = 'mastodon'
  connectionError.value = ''
  try {
    mastodonPending.value = await $fetch('/api/connections/mastodon/begin', { method: 'POST', body: { instance: mastodonForm.instance } })
  } catch (error) {
    connectionError.value = error instanceof Error ? error.message : 'Unable to start Mastodon authorization.'
  } finally { connectionBusy.value = '' }
}

const finishMastodon = async () => {
  if (!mastodonPending.value) return
  connectionBusy.value = 'mastodon'
  connectionError.value = ''
  try {
    await $fetch('/api/connections/mastodon/finish', { method: 'POST', body: { state: mastodonPending.value.state, code: mastodonForm.code } })
    mastodonForm.code = ''
    mastodonPending.value = undefined
    await refreshConnections()
  } catch (error) {
    connectionError.value = error instanceof Error ? error.message : 'Unable to finish Mastodon authorization.'
  } finally { connectionBusy.value = '' }
}

const changeThreadsChannel = async (event: Event) => {
  const channelId = (event.target as HTMLSelectElement).value
  if (!channelId) return
  connectionBusy.value = 'threads'
  connectionError.value = ''
  try {
    await $fetch('/api/connections/threads/channel', { method: 'POST', body: { channelId } })
    await refreshConnections()
  } catch (error) {
    connectionError.value = error instanceof Error ? error.message : 'Unable to select the Threads channel.'
  } finally {
    connectionBusy.value = ''
  }
}

const refreshThreadsChannels = async () => {
  connectionBusy.value = 'threads'
  connectionError.value = ''
  try {
    await $fetch('/api/connections/threads/refresh', { method: 'POST' })
    await refreshConnections()
  } catch (error) {
    connectionError.value = error instanceof Error ? error.message : 'Unable to refresh Threads channels.'
  } finally {
    connectionBusy.value = ''
  }
}

const connectStorage = async () => {
  connectionBusy.value = 'storage'
  connectionError.value = ''
  try {
    await $fetch('/api/connections/storage', { method: 'POST', body: storageForm })
    storageForm.accessKeyId = ''
    storageForm.secretAccessKey = ''
    await refreshConnections()
  } catch (error) {
    connectionError.value = error instanceof Error ? error.message : 'Unable to connect storage.'
  } finally {
    connectionBusy.value = ''
  }
}

const changeBufferChannel = async (event: Event) => {
  const channelId = (event.target as HTMLSelectElement).value
  if (!channelId) return
  connectionBusy.value = 'buffer'
  connectionError.value = ''
  try {
    await $fetch('/api/connections/buffer/channel', { method: 'POST', body: { channelId } })
    await refreshConnections()
  } catch (error) {
    connectionError.value = error instanceof Error ? error.message : 'Unable to select the X channel.'
  } finally {
    connectionBusy.value = ''
  }
}

const refreshBuffer = async () => {
  connectionBusy.value = 'buffer'
  connectionError.value = ''
  try {
    await $fetch('/api/connections/buffer/refresh', { method: 'POST' })
    await refreshConnections()
  } catch (error) {
    connectionError.value = error instanceof Error ? error.message : 'Unable to refresh Buffer channels.'
  } finally {
    connectionBusy.value = ''
  }
}

const beginLensConnect = async () => {
  connectionBusy.value = 'lens'
  lensError.value = ''
  try {
    const lens = await import('../../../../packages/shared/src/utils/requests/lens')
    lensChoices.value = await lens.getLensAccounts()
  } catch (error) {
    lensError.value = error instanceof Error ? error.message : 'Unable to connect a Lens wallet.'
  } finally {
    connectionBusy.value = ''
  }
}

const connectLensAccount = async (account: LensAvailableAccount) => {
  if (!lensChoices.value) return
  connectionBusy.value = 'lens'
  lensError.value = ''
  try {
    const lens = await import('../../../../packages/shared/src/utils/requests/lens')
    const storage = await import('../../../../packages/shared/src/utils/requests/local-posting-storage')
    const store = {
      theme: 'light',
      userData: {
        account: '',
        signature: '',
        address: '',
        authToken: '',
        avatar: '',
        weight: 0,
        fid: '',
        connected: {
          farcaster: false,
          lens: false,
          bsky: false,
          threads: false,
          mastodon: false
        }
      },
      $subscribe: () => () => undefined
    }
    await lens.connectLens(store, lensChoices.value.walletAddress, account)
    const session = await storage.getStoredLensAuthSession()
    if (!session) throw new Error('Lens did not create an authentication session.')
    await $fetch('/api/connections/lens', { method: 'POST', body: session })
    await storage.clearLensAuthSession()
    lensChoices.value = undefined
    await refreshConnections()
  } catch (error) {
    lensError.value = error instanceof Error ? error.message : 'Unable to save the Lens connection.'
  } finally {
    connectionBusy.value = ''
  }
}

const disconnect = async (platform: string) => {
  connectionBusy.value = platform
  connectionError.value = ''
  try {
    await $fetch(`/api/connections/${platform}`, { method: 'DELETE' })
    selectedPlatforms.value = selectedPlatforms.value.filter((selected) => selected !== platform)
    await refreshConnections()
  } catch (error) {
    connectionError.value = error instanceof Error ? error.message : 'Unable to remove the connection.'
  } finally {
    connectionBusy.value = ''
  }
}

const publishPost = async () => {
  postBusy.value = true
  postError.value = ''
  postResults.value = []
  try {
    const body = new FormData()
    body.append('text', postText.value)
    selectedPlatforms.value.forEach((platform) => body.append('platforms', platform))
    mediaFiles.value.forEach((file) => body.append('media', file))
    const response = await $fetch<{ results: typeof postResults.value }>('/api/posts', {
      method: 'POST',
      body
    })
    postResults.value = response.results
    if (response.results.every(({ ok }) => ok)) {
      postText.value = ''
      mediaFiles.value = []
    }
  } catch (error) {
    postError.value = error instanceof Error ? error.message : 'Unable to publish the post.'
  } finally {
    postBusy.value = false
  }
}

const addMediaFiles = (event: Event) => {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files || [])
  if (files.length > 10) {
    postError.value = 'Attach no more than 10 files.'
    input.value = ''
    return
  }
  if (files.some((file) => file.size > 100 * 1024 * 1024)) {
    postError.value = 'Each file must be 100 MB or smaller.'
    input.value = ''
    return
  }
  mediaFiles.value = files
  postError.value = ''
}

const shortAddress = (address?: string) =>
  address ? `${address.slice(0, 4)}...${address.slice(-4)}` : ''

const removeMediaFile = (index: number) => {
  mediaFiles.value = mediaFiles.value.filter((_, fileIndex) => fileIndex !== index)
}

const signOut = async () => {
  await $fetch('/api/auth/logout', { method: 'POST' })
  mastodonPending.value = undefined
  mastodonForm.token = ''
  mastodonForm.code = ''
  await refreshAuth()
  activeTab.value = 'connections'
}

const createUser = async () => {
  adminBusy.value = true
  adminError.value = ''
  try {
    await $fetch('/api/admin/users', { method: 'POST', body: adminForm })
    adminForm.username = ''
    adminForm.password = ''
    await refreshUsers()
  } catch (error) {
    adminError.value = error instanceof Error ? error.message : 'Unable to create the account.'
  } finally {
    adminBusy.value = false
  }
}

watch(() => authState.value?.user?.role, (role) => {
  if (role === 'admin') refreshUsers()
}, { immediate: true })
</script>

<template>
  <main class="page-shell">
    <header class="mb-10 grid items-center gap-4 lg:grid-cols-[1fr_auto_1fr]">
      <span class="hidden lg:block" aria-hidden="true"></span>
      <NuxtLink to="/" class="flex items-center justify-center gap-3 no-underline">
        <img :src="'/logo.png'" alt="" class="size-12 shrink-0 rounded-2xl object-cover">
        <span class="text-center sm:text-left">
          <strong class="block text-lg leading-tight text-slate-950">LocalCrosspost</strong>
          <span class="block text-sm text-slate-500">Your accounts. Your posts. Your server.</span>
        </span>
      </NuxtLink>
      <div class="flex items-center justify-center gap-3 lg:justify-end">
        <UColorModeSwitch label="Dark mode" color="neutral" size="sm" />
        <UButton
          v-if="authState?.user"
          color="neutral"
          variant="outline"
          icon="i-lucide-log-out"
          class="cursor-pointer whitespace-nowrap"
          @click="signOut"
        >
          Sign out
        </UButton>
      </div>
    </header>

    <section v-if="!authState?.user" class="surface mx-auto max-w-lg p-7 sm:p-9">
      <p class="mb-2 text-sm font-semibold uppercase tracking-wide text-indigo-600">
        {{ authMode === 'register' ? 'Initial setup' : 'Welcome back' }}
      </p>
      <h1 class="text-2xl font-bold text-slate-950">
        {{ authMode === 'register' ? 'Create the administrator account' : 'Sign in to your workspace' }}
      </h1>
      <p class="muted mt-2 text-sm">
        {{ authMode === 'register'
          ? 'Public registration closes permanently after this first account is created.'
          : 'Your connections and credentials stay on this server.' }}
      </p>
      <form class="mt-7 space-y-4" @submit.prevent="submitAuth">
        <label class="block text-sm font-medium text-slate-700">
          Username
          <UInput v-model="authForm.username" class="mt-1.5 w-full" autocomplete="username" required minlength="3" maxlength="32" />
        </label>
        <label class="block text-sm font-medium text-slate-700">
          Password
          <UInput
            v-model="authForm.password"
            class="mt-1.5 w-full"
            type="password"
            :autocomplete="authMode === 'register' ? 'new-password' : 'current-password'"
            required
            minlength="12"
            maxlength="256"
          />
          <span class="muted mt-1 block text-xs">Use at least 12 characters.</span>
        </label>
        <p v-if="authError" role="alert" class="text-sm text-red-600">{{ authError }}</p>
        <UButton type="submit" block :loading="authBusy">
          {{ authMode === 'register' ? 'Create administrator' : 'Sign in' }}
        </UButton>
      </form>
    </section>

    <template v-else>
      <section class="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="text-sm font-medium text-indigo-600">Private workspace</p>
          <h1 class="mt-1 text-3xl font-bold tracking-tight text-slate-950">Good to see you, {{ authState.user.username }}</h1>
          <p class="muted mt-2">Manage your social connections and publish from one place.</p>
        </div>
        <div class="workspace-tabs flex rounded-xl bg-slate-200/70 p-1" role="tablist" aria-label="Workspace sections">
          <button
            class="cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold transition hover:brightness-90 dark:hover:brightness-125"
            :class="activeTab === 'connections' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'"
            role="tab"
            :aria-selected="activeTab === 'connections'"
            @click="activeTab = 'connections'"
          >
            Connections
          </button>
          <button
            class="cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold transition hover:brightness-90 dark:hover:brightness-125"
            :class="activeTab === 'compose' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'"
            role="tab"
            :aria-selected="activeTab === 'compose'"
            @click="activeTab = 'compose'"
          >
            Create post
          </button>
        </div>
      </section>

      <section v-if="!connections && connectionsStatus !== 'error'" class="surface p-6" role="status" aria-live="polite">
        Loading your connections…
      </section>
      <section v-else-if="!connections" class="surface p-6" role="alert">
        <p>Could not load your connections. Please try again.</p>
        <UButton class="mt-4 cursor-pointer" color="neutral" variant="outline" @click="refreshConnections()">Retry</UButton>
      </section>
      <section v-else-if="activeTab === 'connections'" class="space-y-6">
        <p v-if="connectionError" role="alert" class="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {{ connectionError }}
        </p>
        <p v-if="orderError" role="alert" class="text-sm text-red-600">{{ orderError }}</p>
        <div ref="connectionList" class="grid gap-4 md:grid-cols-3">
          <div v-for="platform in connectionOrder" :key="platform" class="relative">
          <ConnectionOrderHandle :label="CONNECTION_LABELS[platform]" @keydown="keyboardMove(platform, $event)" />
          <article v-if="platform === 'mastodon'" class="surface flex h-full flex-col p-5">
            <div class="flex items-center gap-3">
              <span class="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-800">
                <UIcon name="simple-icons:mastodon" class="size-5" />
              </span>
              <h2 class="font-semibold text-slate-950">Mastodon</h2>
            </div>
            <template v-if="isConnected('mastodon')">
              <p class="muted mt-4 text-sm">Connected as @{{ connectionFor('mastodon')?.metadata.username }}</p>
              <a v-if="connectedProfileUrl('mastodon')" :href="connectedProfileUrl('mastodon')" target="_blank" rel="noopener noreferrer" class="mt-2 text-sm text-indigo-600 underline">Open Mastodon profile</a>
              <UButton class="mt-4" color="neutral" variant="outline" :loading="connectionBusy === 'mastodon'" @click="disconnect('mastodon')">Disconnect</UButton>
            </template>
            <template v-else>
              <p class="muted mt-4 text-sm">Enter your instance and connect with an access token or authorize this app.</p>
              <UInput v-model="mastodonForm.instance" class="mt-4 w-full" type="url" placeholder="https://mastodon.social" aria-label="Mastodon instance URL" :disabled="!!mastodonPending" />
              <template v-if="!mastodonPending">
                <form class="mt-3 space-y-3" @submit.prevent="connectMastodon">
                  <UInput v-model="mastodonForm.token" class="w-full" type="password" placeholder="Access token" autocomplete="new-password" required />
                  <UButton type="submit" block :loading="connectionBusy === 'mastodon'">Connect token</UButton>
                </form>
                <UButton class="mt-3" block color="neutral" variant="outline" :loading="connectionBusy === 'mastodon'" @click="beginMastodon">Authorize with Mastodon</UButton>
              </template>
              <form v-else class="mt-3 space-y-3" @submit.prevent="finishMastodon">
                <a :href="mastodonPending.authorizationUrl" target="_blank" rel="noopener noreferrer" class="text-sm text-indigo-600 underline">Open Mastodon authorization</a>
                <p class="muted text-xs">Authorize the app, then paste the displayed code below.</p>
                <UInput v-model="mastodonForm.code" class="w-full" placeholder="Authorization code" autocomplete="off" required />
                <UButton type="submit" block :loading="connectionBusy === 'mastodon'">Finish connection</UButton>
                <UButton block color="neutral" variant="outline" @click="mastodonPending = undefined">Cancel</UButton>
              </form>
            </template>
          </article>
          <article v-if="platform === 'farcaster'" class="surface flex h-full flex-col p-5">
            <div class="flex items-center gap-3">
              <span class="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-800">
                <UIcon name="simple-icons:farcaster" class="size-5" />
              </span>
              <h2 class="font-semibold text-slate-950">Farcaster</h2>
            </div>
            <template v-if="isConnected('farcaster')">
              <p class="muted mt-4 text-sm">Connected as @{{ connectionFor('farcaster')?.metadata.username }}</p>
              <a v-if="connectedProfileUrl('farcaster')" :href="connectedProfileUrl('farcaster')" target="_blank" rel="noopener noreferrer" class="mt-2 text-sm text-indigo-600 underline">Open Farcaster profile</a>
              <UButton class="mt-4" color="neutral" variant="outline" :loading="connectionBusy === 'farcaster'" @click="disconnect('farcaster')">Disconnect</UButton>
            </template>
            <template v-else>
              <p class="muted mt-4 text-sm">Paste a Farcaster token or sign with the wallet that owns your FID. Wallet login requests a 1,000-day token with access to your account, not just posting. Disconnecting here does not revoke it.</p>
              <form class="mt-4 space-y-3" @submit.prevent="connectFarcaster(false)">
                <UInput v-model="farcasterToken" class="w-full" placeholder="Farcaster token" type="password" autocomplete="new-password" required />
                <UButton type="submit" block :loading="connectionBusy === 'farcaster'">Connect token</UButton>
              </form>
              <UButton class="mt-3" block color="neutral" variant="outline" :loading="connectionBusy === 'farcaster'" @click="connectFarcaster(true)">Connect wallet</UButton>
            </template>
          </article>
          <article v-if="platform === 'bsky'" class="surface flex h-full flex-col p-5">
            <div class="flex items-center gap-3">
              <span class="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-800">
                <UIcon name="simple-icons:bluesky" class="size-5" />
              </span>
              <h2 class="font-semibold text-slate-950">Bluesky</h2>
            </div>
            <p class="muted mt-4 text-sm">
              {{ isConnected('bsky') ? `Connected as @${connectionFor('bsky')?.metadata.handle}` : 'Use a Bluesky app password; your account password is never needed.' }}
            </p>
            <a v-if="connectedProfileUrl('bsky')" :href="connectedProfileUrl('bsky')" target="_blank" rel="noopener noreferrer" class="mt-2 text-sm text-indigo-600 underline">Open Bluesky profile</a>
            <form v-if="!isConnected('bsky')" class="mt-4 space-y-3" @submit.prevent="connectBluesky">
              <UInput v-model="blueskyForm.identifier" class="w-full" placeholder="Handle or email" autocomplete="username" required />
              <UInput v-model="blueskyForm.appPassword" class="w-full" placeholder="App password" type="password" autocomplete="new-password" required />
              <UButton type="submit" block :loading="connectionBusy === 'bsky'">Connect Bluesky</UButton>
            </form>
            <UButton v-else class="mt-4" color="neutral" variant="outline" :loading="connectionBusy === 'bsky'" @click="disconnect('bsky')">
              Disconnect
            </UButton>
          </article>
          <article v-if="platform === 'x'" class="surface flex h-full flex-col p-5">
            <div class="flex items-center gap-3">
              <span class="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-800">
                <UIcon name="simple-icons:x" class="size-5" />
              </span>
              <h2 class="font-semibold text-slate-950">X via Buffer</h2>
            </div>
            <p class="muted mt-4 text-sm">
              {{ isConnected('buffer') ? 'Connected. Channel discovery is cached until you refresh.' : 'Connect Buffer with your API key, then choose an X channel.' }}
            </p>
            <form v-if="!isConnected('buffer')" class="mt-4 space-y-3" @submit.prevent="connectBuffer">
              <UInput v-model="bufferApiKey" class="w-full" placeholder="Buffer API key" type="password" autocomplete="new-password" required />
              <UButton type="submit" block :loading="connectionBusy === 'buffer'">Connect Buffer</UButton>
            </form>
            <div v-else class="mt-4 space-y-3">
              <select
                class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                :value="connectionFor('buffer')?.metadata.selectedChannelId"
                :disabled="connectionBusy === 'buffer'"
                aria-label="Select X channel"
                @change="changeBufferChannel"
              >
                <option v-for="channel in connectionFor('buffer')?.metadata.channels || []" :key="channel.id" :value="channel.id">
                  {{ channel.displayName || channel.name }}
                </option>
              </select>
              <p class="muted text-xs">
                Cached {{ connectionFor('buffer')?.metadata.channelsCachedAt
                  ? new Date(connectionFor('buffer')!.metadata.channelsCachedAt!).toLocaleString()
                  : 'channel list' }}
              </p>
              <a v-if="connectedProfileUrl('buffer')" :href="connectedProfileUrl('buffer')" target="_blank" rel="noopener noreferrer" class="block text-sm text-indigo-600 underline">Open X profile</a>
              <div class="flex gap-2">
                <UButton class="flex-1" color="neutral" variant="outline" :loading="connectionBusy === 'buffer'" @click="refreshBuffer">Refresh channels</UButton>
                <UButton color="neutral" variant="outline" :loading="connectionBusy === 'buffer'" @click="disconnect('buffer')">Disconnect</UButton>
              </div>
            </div>
          </article>
          <article v-if="platform === 'lens'" class="surface flex h-full flex-col p-5">
            <div class="flex items-center gap-3">
              <span class="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-800">
                <span class="lens-icon"><img :src="'/lens.svg'" alt=""></span>
              </span>
              <h2 class="font-semibold text-slate-950">Lens</h2>
            </div>
            <p class="muted mt-4 flex-1 text-sm">
              {{ isConnected('lens')
                ? (connectionFor('lens')?.metadata.accountHandle || connectionFor('lens')?.metadata.accountName || shortAddress(connectionFor('lens')?.metadata.accountAddress))
                : "Sign in with your wallet. LocalCrosspost uses Palus's Lens app ID and enables Signless." }}
            </p>
            <p v-if="isConnected('lens')" class="muted mt-1 text-xs">
              {{ shortAddress(connectionFor('lens')?.metadata.accountAddress) }}
            </p>
            <a v-if="connectedProfileUrl('lens')" :href="connectedProfileUrl('lens')" target="_blank" rel="noopener noreferrer" class="mt-2 text-sm text-indigo-600 underline">Open Lens profile</a>
            <div v-if="isConnected('lens')" class="mt-4">
              <UButton color="neutral" variant="outline" :loading="connectionBusy === 'lens'" @click="disconnect('lens')">
                Disconnect
              </UButton>
            </div>
            <div v-else-if="lensChoices" class="mt-4 space-y-2">
              <button
                v-for="account in lensChoices.accounts"
                :key="account.address"
                type="button"
                class="flex w-full items-center gap-3 rounded-xl border border-slate-200 p-3 text-left hover:border-indigo-400"
                :disabled="connectionBusy === 'lens'"
                @click="connectLensAccount(account)"
              >
                <img v-if="account.avatarUrl" :src="account.avatarUrl" alt="" class="size-9 rounded-full object-cover">
                <span v-else class="flex size-9 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold">
                  {{ (account.handle || account.name || 'L').slice(0, 1).toUpperCase() }}
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-sm font-semibold text-slate-800">{{ account.handle || account.name || shortAddress(account.address) }}</span>
                  <span class="block text-xs text-slate-500">{{ shortAddress(account.address) }}</span>
                </span>
                <UIcon name="i-lucide-arrow-right" class="size-4 text-slate-400" />
              </button>
              <UButton class="w-full" color="neutral" variant="outline" :disabled="connectionBusy === 'lens'" @click="lensChoices = undefined">
                Cancel
              </UButton>
            </div>
            <UButton v-else class="mt-4" color="neutral" variant="outline" :loading="connectionBusy === 'lens'" @click="beginLensConnect">
              Connect Lens
            </UButton>
            <p v-if="lensError" role="alert" class="mt-3 text-sm text-red-600">{{ lensError }}</p>
          </article>
          <article v-if="platform === 'threads'" class="surface flex h-full flex-col p-5">
            <div class="flex items-center gap-3">
              <span class="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-800">
                <UIcon name="simple-icons:threads" class="size-5" />
              </span>
              <h2 class="font-semibold text-slate-950">Threads</h2>
            </div>
            <template v-if="!isConnected('threads')">
              <p class="muted mt-4 text-sm">Connect a Meta tester token or a Threads channel through Buffer.</p>
              <form class="mt-4 space-y-3" @submit.prevent="connectThreads">
                <select v-model="threadsMode" aria-label="Threads connection method" class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                  <option value="direct">Official Threads API</option>
                  <option value="buffer">Buffer</option>
                </select>
                <p v-if="threadsMode === 'direct'" class="muted text-xs">Add and accept a Threads tester in your Meta app, then generate a long-lived token in the Threads dashboard. Media posts require temporary storage.</p>
                <UInput v-model="threadsCredential" class="w-full" :placeholder="threadsMode === 'direct' ? 'Long-lived tester token' : 'Buffer API key'" type="password" autocomplete="new-password" required />
                <UButton type="submit" block :loading="connectionBusy === 'threads'">Connect Threads</UButton>
              </form>
            </template>
            <template v-else>
              <p class="muted mt-4 text-sm">
                {{ connectionFor('threads')?.metadata.mode === 'direct' ? `Connected as @${connectionFor('threads')?.metadata.username} via Threads API` : 'Connected via Buffer. Channels are cached until refreshed.' }}
              </p>
              <a v-if="connectedProfileUrl('threads')" :href="connectedProfileUrl('threads')" target="_blank" rel="noopener noreferrer" class="mt-2 text-sm text-indigo-600 underline">Open Threads profile</a>
              <select v-if="connectionFor('threads')?.metadata.mode === 'buffer'" class="mt-3 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                :value="connectionFor('threads')?.metadata.selectedChannelId" :disabled="connectionBusy === 'threads'"
                aria-label="Select Threads channel" @change="changeThreadsChannel">
                <option v-for="channel in connectionFor('threads')?.metadata.channels || []" :key="channel.id" :value="channel.id">{{ channel.displayName || channel.name }}</option>
              </select>
              <div class="mt-4 flex gap-2">
                <UButton v-if="connectionFor('threads')?.metadata.mode === 'buffer'" color="neutral" variant="outline" :loading="connectionBusy === 'threads'" @click="refreshThreadsChannels">Refresh channels</UButton>
                <UButton color="neutral" variant="outline" :loading="connectionBusy === 'threads'" @click="disconnect('threads')">Disconnect</UButton>
              </div>
            </template>
          </article>
          </div>
        </div>

        <section class="surface p-6">
          <h2 class="text-lg font-semibold text-slate-950">Temporary media storage</h2>
          <p class="muted mt-2 text-sm">Connect one S3-compatible bucket for integrations that need a temporary downloadable URL. Configure a lifecycle rule for the <code>localcrosspost/</code> prefix to expire objects within seven days; disconnecting does not delete existing objects.</p>
          <template v-if="isConnected('storage')">
            <p class="mt-4 text-sm">{{ connectionFor('storage')?.metadata.provider?.toUpperCase() }}: {{ connectionFor('storage')?.metadata.bucket }}</p>
            <UButton class="mt-3" color="neutral" variant="outline" :loading="connectionBusy === 'storage'" @click="disconnect('storage')">Disconnect storage</UButton>
          </template>
          <form v-else class="mt-4 grid gap-3 md:grid-cols-2" @submit.prevent="connectStorage">
            <label class="text-sm">Provider
              <select v-model="storageForm.provider" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                <option value="s3">AWS S3</option><option value="r2">Cloudflare R2</option><option value="tigris">Tigris</option><option value="oci">Oracle Cloud (OCI)</option>
              </select>
            </label>
            <label class="text-sm">S3-compatible HTTPS endpoint<UInput v-model="storageForm.endpoint" class="mt-1 w-full" placeholder="https://account.r2.cloudflarestorage.com" required /></label>
            <label class="text-sm">Region<UInput v-model="storageForm.region" class="mt-1 w-full" placeholder="auto" required /></label>
            <label class="text-sm">Bucket<UInput v-model="storageForm.bucket" class="mt-1 w-full" required /></label>
            <label class="text-sm">Access key ID<UInput v-model="storageForm.accessKeyId" class="mt-1 w-full" autocomplete="off" required /></label>
            <label class="text-sm">Secret access key<UInput v-model="storageForm.secretAccessKey" class="mt-1 w-full" type="password" autocomplete="new-password" required /></label>
            <UButton type="submit" :loading="connectionBusy === 'storage'">Connect storage</UButton>
          </form>
        </section>

        <section v-if="authState.user.role === 'admin'" class="surface p-6">
          <div class="mb-5">
            <h2 class="text-lg font-semibold text-slate-950">Manage users</h2>
            <p class="muted mt-1 text-sm">Create accounts for people who can access this instance.</p>
          </div>
          <form class="grid gap-3 md:grid-cols-[1fr_1fr_auto]" @submit.prevent="createUser">
            <UInput v-model="adminForm.username" placeholder="Username" autocomplete="off" required minlength="3" maxlength="32" />
            <UInput v-model="adminForm.password" placeholder="Temporary password (12+ characters)" type="password" autocomplete="new-password" required minlength="12" maxlength="256" />
            <UButton type="submit" :loading="adminBusy">Create user</UButton>
          </form>
          <p v-if="adminError" role="alert" class="mt-3 text-sm text-red-600">{{ adminError }}</p>
          <div v-if="users?.length" class="mt-6 divide-y divide-slate-100">
            <div v-for="user in users" :key="user.id" class="flex items-center justify-between py-3 text-sm">
              <span class="font-medium text-slate-800">{{ user.username }}</span>
              <span class="text-slate-500">{{ user.role }}</span>
            </div>
          </div>
        </section>
      </section>

      <section v-else class="surface mx-auto max-w-3xl p-6 sm:p-8">
        <div class="mb-6">
          <h2 class="text-xl font-semibold text-slate-950">Compose a post</h2>
          <p class="muted mt-1 text-sm">Choose the connected platforms where you want to publish.</p>
        </div>
        <UTextarea v-model="postText" class="w-full" :rows="7" placeholder="What would you like to share?" />
        <p class="muted mt-2 text-sm">Threads API media uses temporary storage (JPEG/PNG up to 8 MB, MP4/MOV up to 100 MB) and can take several minutes to process. Farcaster accepts up to two images or videos. Bluesky and Lens currently accept images only.</p>
        <div class="mt-5 flex flex-wrap gap-4">
          <label v-for="platform in [
            { id: 'bsky', name: 'Bluesky' },
            { id: 'mastodon', name: 'Mastodon' },
            { id: 'buffer', name: 'X via Buffer' },
            { id: 'lens', name: 'Lens' },
            { id: 'threads', name: 'Threads' },
            { id: 'farcaster', name: 'Farcaster' }
          ]" :key="platform.id" class="flex items-center gap-2 text-sm text-slate-700">
            <input v-model="selectedPlatforms" type="checkbox" :value="platform.id" :disabled="!isConnected(platform.id)" class="size-4 accent-indigo-600">
            {{ platform.name }}
            <span v-if="!isConnected(platform.id)" class="text-xs text-slate-400">(not connected)</span>
          </label>
        </div>
        <div class="mt-5 flex flex-wrap items-center justify-between gap-4">
          <label class="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-indigo-700 hover:text-indigo-900">
            <UIcon name="i-lucide-paperclip" class="size-4" />
            Attach media
            <input class="sr-only" type="file" accept="image/*,video/*,.pdf" multiple @change="addMediaFiles">
          </label>
          <UButton :loading="postBusy" :disabled="!postText.trim() || !selectedPlatforms.length" @click="publishPost">Publish</UButton>
        </div>
        <ul v-if="mediaFiles.length" class="mt-4 space-y-2">
          <li v-for="(file, index) in mediaFiles" :key="`${file.name}-${index}`" class="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
            <span class="truncate text-slate-700">{{ file.name }} <span class="text-slate-400">({{ Math.ceil(file.size / 1024) }} KB)</span></span>
            <button type="button" class="ml-3 text-slate-500 hover:text-red-600" :aria-label="`Remove ${file.name}`" @click="removeMediaFile(index)">
              <UIcon name="i-lucide-x" class="size-4" />
            </button>
          </li>
        </ul>
        <p v-if="postError" role="alert" class="mt-4 text-sm text-red-600">{{ postError }}</p>
        <div v-if="postResults.length" class="mt-5 space-y-2" aria-live="polite">
          <p v-for="result in postResults" :key="result.platform" class="rounded-lg p-3 text-sm"
             :class="result.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'">
            {{ result.platform === 'bsky' ? 'Bluesky' : result.platform === 'buffer' ? 'X via Buffer' : result.platform === 'threads' ? 'Threads' : result.platform === 'farcaster' ? 'Farcaster' : result.platform === 'mastodon' ? 'Mastodon' : 'Lens' }}:
            {{ result.ok ? 'Post published.' : result.error }}
            {{ result.post?.warning }}
          </p>
        </div>
      </section>
    </template>
  </main>
</template>
