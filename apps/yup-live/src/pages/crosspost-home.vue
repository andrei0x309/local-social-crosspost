<template>
  <section class="mx-auto max-w-3xl px-4 py-8 text-stone-100">
    <h1 class="mb-2 text-3xl font-semibold">Yup Live</h1>
    <p class="mb-8 text-stone-300">
      Connect your accounts and publish one post to Bluesky and X. Account sessions stay
      in this browser.
    </p>

    <div class="grid gap-6 md:grid-cols-2">
      <form class="glassCard" @submit.prevent="connectBsky">
        <h2 class="mb-4 text-xl font-medium">Bluesky</h2>
        <p v-if="isBskyConnected" class="mb-4 text-emerald-300">Connected on this device</p>
        <template v-else>
          <label class="mb-2 block" for="bsky-handle">Handle</label>
          <input
            id="bsky-handle"
            v-model="bskyHandle"
            autocomplete="username"
            class="mb-4 w-full rounded border border-stone-500 bg-stone-800 p-2 text-white"
            placeholder="you.bsky.social"
            required
          />
          <label class="mb-2 block" for="bsky-app-password">App password</label>
          <input
            id="bsky-app-password"
            v-model="bskyAppPassword"
            autocomplete="current-password"
            class="mb-4 w-full rounded border border-stone-500 bg-stone-800 p-2 text-white"
            type="password"
            required
          />
        </template>
        <button
          v-if="isBskyConnected"
          class="rounded bg-stone-700 px-4 py-2 hover:bg-stone-600"
          :disabled="isDisconnectingBsky"
          type="button"
          @click="disconnectBsky"
        >
          Disconnect
        </button>
        <button
          v-else
          class="rounded bg-blue-700 px-4 py-2 hover:bg-blue-600"
          :disabled="isConnectingBsky"
          type="submit"
        >
          {{ isConnectingBsky ? "Connecting…" : "Connect Bluesky" }}
        </button>
      </form>

      <div class="glassCard">
        <h2 class="mb-4 text-xl font-medium">X</h2>
        <p class="mb-4" :class="isTwitterConnected ? 'text-emerald-300' : 'text-stone-300'">
          {{ isTwitterConnected ? "Connected on this device" : "Connect using X OAuth" }}
        </p>
        <button
          v-if="isTwitterConnected"
          class="rounded bg-stone-700 px-4 py-2 hover:bg-stone-600"
          :disabled="isDisconnectingTwitter"
          type="button"
          @click="disconnectTwitter"
        >
          Disconnect
        </button>
        <button
          v-else
          class="rounded bg-stone-700 px-4 py-2 hover:bg-stone-600"
          :disabled="isConnectingTwitter"
          type="button"
          @click="connectTwitter"
        >
          {{ isConnectingTwitter ? "Connecting…" : "Connect X" }}
        </button>
      </div>
    </div>

    <div class="mt-8 rounded-lg border border-stone-700 p-5">
      <h2 class="mb-2 text-xl font-medium">Cross-post</h2>
      <p class="mb-4 text-stone-300">
        Posts are sent directly to the connected providers. You can choose which account
        receives each post.
      </p>
      <button
        class="rounded bg-blue-700 px-5 py-3 hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
        :disabled="!canCrossPost"
        type="button"
        @click="openComposer"
      >
        Create post
      </button>
      <p v-if="!canCrossPost" class="mt-3 text-sm text-stone-400">
        Connect Bluesky or X to start posting.
      </p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useMainStore, openPostModal } from "@/store/main";
import {
  connectBlueSky,
  disconnectBlueSky,
  LOCAL_POSTING_PLATFORMS,
  restoreLocalPostingConnections,
} from "shared/src/utils/requests/bsky";
import { linkTwitter, unlinkTwitter } from "shared/src/utils/requests/twitter";
import { stackAlertError, stackAlertSuccess } from "@/store/alertStore";

const store = useMainStore();
const bskyHandle = ref("");
const bskyAppPassword = ref("");
const isConnectingBsky = ref(false);
const isDisconnectingBsky = ref(false);
const isConnectingTwitter = ref(false);
const isDisconnectingTwitter = ref(false);
const isBskyConnected = ref(false);
const isTwitterConnected = computed(() => !!store.userData.connected?.twitter);
const canCrossPost = computed(() => isBskyConnected.value || isTwitterConnected.value);
const settingsModal = ref(false);

onMounted(() => {
  restoreLocalPostingConnections(store);
  isBskyConnected.value = !!store.userData.connected?.bsky;
});

const connectBsky = async () => {
  const connected = await connectBlueSky({
    store,
    bskyUser: bskyHandle.value,
    bskyAppPassword: bskyAppPassword.value,
    stackAlertError,
    stackAlertSuccess,
    isConnectedToBsky: isBskyConnected,
    isConnectToBsky: isConnectingBsky,
    settingsModal,
  });
  if (connected) bskyAppPassword.value = "";
};

const disconnectBsky = async () => {
  await disconnectBlueSky({
    store,
    stackAlertError,
    stackAlertSuccess,
    isDisconnectFromBlueSky: isDisconnectingBsky,
    isConnectedToBsky: isBskyConnected,
  });
};

const connectTwitter = async () => {
  isConnectingTwitter.value = true;
  const result = await linkTwitter({
    redirectUri:
      import.meta.env.VITE_X_WEB_REDIRECT_URI ||
      `${window.location.origin}/oauth/twitter/callback`,
  });
  if (result.error) {
    stackAlertError(result.msg);
    isConnectingTwitter.value = false;
  }
};

const disconnectTwitter = async () => {
  isDisconnectingTwitter.value = true;
  const result = await unlinkTwitter(store);
  if (result.error) stackAlertError(result.msg);
  else stackAlertSuccess(result.msg);
  isDisconnectingTwitter.value = false;
};

const openComposer = () => {
  openPostModal(store, null, LOCAL_POSTING_PLATFORMS);
};
</script>
