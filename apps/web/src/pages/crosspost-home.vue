<template>
  <section class="mx-auto max-w-3xl px-4 py-8 text-stone-100">
    <h1 class="mb-2 text-3xl font-semibold">LocalCrosspost</h1>
    <p class="mb-8 text-stone-300">
      Connect Bluesky or Lens and publish directly from this browser. Provider sessions
      stay on this device.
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

      <section class="glassCard">
        <h2 class="mb-4 text-xl font-medium">Lens</h2>
        <p v-if="isLensConnected" class="mb-4 text-emerald-300">
          Connected as {{ lensAddress }}
        </p>
        <p v-else class="mb-4 text-stone-300">
          Connect a wallet to publish to Lens Chain. Your wallet signs each transaction.
        </p>
        <button
          v-if="isLensConnected"
          class="rounded bg-stone-700 px-4 py-2 hover:bg-stone-600"
          :disabled="isDisconnectingLens"
          type="button"
          @click="disconnectLensAccount"
        >
          {{ isDisconnectingLens ? "Disconnecting…" : "Disconnect" }}
        </button>
        <button
          v-else
          class="rounded bg-blue-700 px-4 py-2 hover:bg-blue-600"
          :disabled="isConnectingLens"
          type="button"
          @click="connectLensAccount"
        >
          {{ isConnectingLens ? "Connecting…" : "Connect Lens wallet" }}
        </button>
      </section>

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
        Connect Bluesky or Lens to start posting.
      </p>
    </div>
  </section>
  <CrossPost :openModal="false" />
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useMainStore, openPostModal } from "@/store/main";
import CrossPost from "@/components/content/post/crossPost.vue";
import {
  connectBlueSky,
  disconnectBlueSky,
  LOCAL_POSTING_PLATFORMS,
  restoreLocalPostingConnections,
} from "shared/src/utils/requests/bsky";
import { getStoredLensAccount } from "shared/src/utils/requests/local-posting-storage";
import { stackAlertError, stackAlertSuccess } from "@/store/alertStore";

const store = useMainStore();
const bskyHandle = ref("");
const bskyAppPassword = ref("");
const isConnectingBsky = ref(false);
const isDisconnectingBsky = ref(false);
const isBskyConnected = ref(false);
const isConnectingLens = ref(false);
const isDisconnectingLens = ref(false);
const isLensConnected = ref(false);
const lensAddress = ref("");
const canCrossPost = computed(() => isBskyConnected.value || isLensConnected.value);
const settingsModal = ref(false);

onMounted(() => {
  restoreLocalPostingConnections(store);
  isBskyConnected.value = !!store.userData.connected?.bsky;
  isLensConnected.value = !!store.userData.connected?.lens;
  lensAddress.value = getStoredLensAccount();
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

const connectLensAccount = async () => {
  isConnectingLens.value = true;
  try {
    const { connectLens } = await import("shared/src/utils/requests/lens");
    lensAddress.value = await connectLens(store);
    isLensConnected.value = true;
    stackAlertSuccess(`Connected Lens wallet ${lensAddress.value}.`);
  } catch (error) {
    stackAlertError(error instanceof Error ? error.message : "Could not connect the Lens wallet.");
  } finally {
    isConnectingLens.value = false;
  }
};

const disconnectLensAccount = async () => {
  isDisconnectingLens.value = true;
  try {
    const { disconnectLens } = await import("shared/src/utils/requests/lens");
    await disconnectLens(store);
    lensAddress.value = "";
    isLensConnected.value = false;
    stackAlertSuccess("Disconnected the Lens wallet on this device.");
  } catch (error) {
    stackAlertError(error instanceof Error ? error.message : "Could not disconnect the Lens wallet.");
  } finally {
    isDisconnectingLens.value = false;
  }
};

const openComposer = () => {
  openPostModal(store, null, LOCAL_POSTING_PLATFORMS);
};
</script>
