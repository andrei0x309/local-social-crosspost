<script setup lang="ts">
const props = defineProps<{ demo: boolean; prefix: string; prefixReady: boolean; prefixError: string }>()
defineEmits<{ retryPrefix: [] }>()
const apiPath = computed(() => `${props.prefix ? `/${props.prefix}` : ''}/api`)
type Token = { id: string; name: string; createdAt: string }
const tokens = ref<Token[]>([])
const loadError = ref('')
const name = ref('')
const secret = ref('')
const error = ref('')
const busy = ref(false)

const refresh = async () => {
  loadError.value = ''
  try {
    tokens.value = await $fetch<Token[]>('/api/tokens')
  } catch (cause) {
    loadError.value = cause instanceof Error ? cause.message : 'Could not load API tokens.'
  }
}

onMounted(refresh)

const createToken = async () => {
  busy.value = true
  error.value = ''
  secret.value = ''
  try {
    const result = await $fetch<{ secret: string }>('/api/tokens', { method: 'POST', body: { name: name.value } })
    secret.value = result.secret
    name.value = ''
    await refresh()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not create API token.'
  } finally {
    busy.value = false
  }
}

const revokeToken = async (id: string) => {
  busy.value = true
  error.value = ''
  try {
    await $fetch(`/api/tokens/${encodeURIComponent(id)}`, { method: 'DELETE' })
    await refresh()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not revoke API token.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="surface space-y-5 p-6">
    <h2 class="text-xl font-semibold">API access</h2>
    <p class="muted text-sm">Tokens can publish posts and view your connection status. They cannot manage connections or account settings. Keep tokens secret and use HTTPS.</p>
    <form class="flex flex-wrap gap-3" @submit.prevent="createToken">
      <UInput v-model="name" placeholder="Token name" maxlength="100" required :disabled="props.demo || busy" />
      <UButton type="submit" :loading="busy" :disabled="props.demo">Generate token</UButton>
    </form>
    <p v-if="secret" class="break-all rounded-lg bg-slate-100 p-3 text-sm">Copy this token now; it will not be shown again: <code>{{ secret }}</code></p>
    <p v-if="error" role="alert" class="text-sm text-red-600">{{ error }}</p>
    <p v-if="loadError" role="alert" class="text-sm text-red-600">{{ loadError }} <button type="button" class="underline" @click="refresh()">Retry</button></p>
    <ul v-if="tokens?.length" class="space-y-2">
      <li v-for="token in tokens" :key="token.id" class="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>{{ token.name }} · {{ new Date(token.createdAt).toLocaleDateString() }}</span>
        <UButton color="neutral" variant="outline" :disabled="props.demo || busy" @click="revokeToken(token.id)">Revoke</UButton>
      </li>
    </ul>
    <div class="space-y-3 text-sm">
      <h3 class="font-semibold">Using the API</h3>
      <p>Send <code>Authorization: Bearer YOUR_TOKEN</code> with each request. Responses are JSON.</p>
      <p v-if="prefixError" role="alert" class="text-red-600">{{ prefixError }} <button type="button" class="underline" @click="$emit('retryPrefix')">Retry</button></p>
      <template v-if="prefixReady">
      <p><code>GET {{ apiPath }}/connections</code> lists connected platform identifiers and their status. The storage connection is not exposed.</p>
      <p>Global credential refresh: configure <code>CREDENTIAL_REFRESH_SECRET</code> on the server and schedule a GET or POST to <code>{{ apiPath }}/credentials/refresh?secret=YOUR_SECRET</code>. Each run processes at most three least-recently-attempted accounts, with a five-minute minimum between runs. Check each result for failures.</p>
      <p>Use HTTPS and prevent query strings from being logged or shared: the scheduler secret grants refresh access for every account. API tokens cannot call this endpoint.</p>
      <p><code>POST {{ apiPath }}/posts</code> accepts multipart form data: one non-empty <code>text</code> field (up to 10,000 characters), one or more <code>platforms</code> fields, and optional repeated <code>media</code> files. At most 10 files and 105 MB total are accepted; individual providers may impose stricter limits.</p>
      <p>Platform identifiers: <code>x</code> (X via Buffer), <code>threads</code>, <code>bsky</code> (Bluesky), <code>mastodon</code>, <code>farcaster</code>, <code>lens</code>.</p>
      <pre class="overflow-x-auto rounded-lg bg-slate-100 p-3"><code>curl https://YOUR_HOST{{ apiPath }}/posts \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -F "text=Hello from a script" \
  -F "platforms=x" -F "platforms=bsky" \
  -F "media=@image.jpg"</code></pre>
      <p>JavaScript example (Node.js 18+):</p>
      <pre class="overflow-x-auto rounded-lg bg-slate-100 p-3"><code>const form = new FormData()
form.append('text', 'Hello from a script')
for (const platform of ['x', 'bsky', 'threads']) form.append('platforms', platform)
const response = await fetch('https://YOUR_HOST{{ apiPath }}/posts', {
  method: 'POST',
  headers: { Authorization: 'Bearer YOUR_TOKEN' },
  body: form
})
if (!response.ok) throw new Error(`Request failed: ${response.status}`)
console.log(await response.json())</code></pre>
      <p>Inspect every entry in <code>results</code>: an HTTP 200 response may contain individual platform failures. Check the target platform before retrying an uncertain result.</p>
      </template>
    </div>
  </section>
</template>
