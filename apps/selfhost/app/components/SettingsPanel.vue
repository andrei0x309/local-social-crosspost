<script setup lang="ts">
const props = defineProps<{ retainPlatforms: boolean; busy: boolean; demo: boolean; error: string; admin: boolean;
  apiPrefix: string; prefixBusy: boolean; prefixError: string }>()
defineEmits<{ change: [value: boolean]; retry: []; savePrefix: [value: string]; retryPrefix: [] }>()
const prefixDraft = ref(props.apiPrefix)
watch(() => props.apiPrefix, (value) => { prefixDraft.value = value })
</script>

<template>
  <section class="surface space-y-4 p-6">
    <h2 class="text-xl font-semibold">Settings</h2>
    <label class="flex items-start gap-3 text-sm">
      <input type="checkbox" class="mt-1 size-4" :checked="retainPlatforms" :disabled="busy || demo"
        @change="$emit('change', ($event.target as HTMLInputElement).checked)" />
      <span>Remember selected posting platforms across browsers. Only currently connected platforms can be selected.</span>
    </label>
    <p v-if="error" role="alert" class="text-sm text-red-600">
      {{ error }} <button type="button" class="underline" @click="$emit('retry')">Retry</button>
    </p>
    <form v-if="admin" class="space-y-3 border-t border-slate-200 pt-4" @submit.prevent="$emit('savePrefix', prefixDraft)">
      <label class="block text-sm font-medium">
        External API prefix
        <UInput v-model="prefixDraft" class="mt-1 w-full" placeholder="Optional prefix" maxlength="63" :disabled="prefixBusy" />
      </label>
      <p class="muted text-sm">Changes token API URLs for everyone and breaks existing clients until updated. This is not a substitute for authentication. Leave empty for the default URL.</p>
      <UButton type="submit" :loading="prefixBusy" :disabled="prefixBusy">Save API prefix</UButton>
    </form>
    <p v-if="admin && prefixError" role="alert" class="text-sm text-red-600">
      {{ prefixError }} <button type="button" class="underline" @click="$emit('retryPrefix')">Retry</button>
    </p>
  </section>
</template>
