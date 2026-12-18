<script setup lang="ts">
import type {
  LensAccountChoices,
  LensAvailableAccount,
} from "../../../../packages/shared/src/utils/requests/lens";
import type { StorageProvider } from "../../../../packages/shared/src/utils/requests/object-storage";
import {
  bufferProfileUrl,
  profileUrl,
} from "../../../../packages/shared/src/utils/requests/profile-url";
import {
  createFarcasterAuthRequest,
  farcasterAuthMessage,
} from "../../../../packages/shared/src/utils/requests/farcaster-api";
import ConnectionOrderHandle from "../../../../packages/shared/src/components/ConnectionOrderHandle.vue";
import {
  CONNECTION_LABELS,
  useConnectionOrder,
} from "../../../../packages/shared/src/utils/connection-order";
import type { ConnectionSummary } from "../types/connections";
const props = defineProps<{ connections: ConnectionSummary[]; refreshConnections: () => Promise<void>; demo: boolean }>();
const emit = defineEmits<{ selectionChange: [] }>();
const selectedPlatforms = defineModel<string[]>({ required: true });
const connections = toRef(props, "connections");
const refreshConnections = () => props.refreshConnections();
const connectionList = ref<HTMLElement | null>(null);
const { order: connectionOrder, orderError, keyboardMove } = useConnectionOrder(
  connectionList
);
const blueskyForm = reactive({ identifier: "", appPassword: "" });
const bufferApiKey = ref("");
const threadsMode = ref<"direct" | "buffer">("direct");
const threadsCredential = ref("");
const farcasterToken = ref("");
const mastodonForm = reactive({ instance: "", token: "", code: "" });
const mastodonPending = ref<{ authorizationUrl: string; state: string }>();
const storageForm = reactive({
  provider: "r2" as StorageProvider,
  endpoint: "",
  region: "auto",
  bucket: "",
  accessKeyId: "",
  secretAccessKey: "",
});
const lensChoices = ref<LensAccountChoices>();
const lensError = ref("");
const connectionError = ref("");
const connectionBusy = ref("");
const isConnected = (platform: string) => connections.value.some((connection) => connection.platform === platform);
const connectionFor = (platform: string) =>
  connections.value?.find((connection) => connection.platform === platform);

const connectedProfileUrl = (
  platform: "bsky" | "lens" | "buffer" | "threads" | "farcaster" | "mastodon"
) => {
  const metadata = connectionFor(platform)?.metadata;
  if (!metadata) return undefined;
  if (platform === "bsky") return profileUrl("bsky", metadata.did || metadata.handle);
  if (platform === "lens") return profileUrl("lens", metadata.accountHandle);
  if (
    platform === "mastodon" &&
    metadata.instance &&
    metadata.username &&
    /^[a-z0-9_]+$/i.test(metadata.username)
  ) {
    try {
      const url = new URL(metadata.instance);
      if (
        url.protocol === "https:" &&
        !url.username &&
        !url.password &&
        url.pathname === "/" &&
        !url.search &&
        !url.hash
      ) {
        return `${url.origin}/@${metadata.username}`;
      }
    } catch {
      return undefined;
    }
  }
  if (platform === "farcaster") return profileUrl("farcaster", metadata.username);
  if (platform === "threads" && metadata.mode === "direct")
    return profileUrl("threads", metadata.username);
  const channel = metadata.channels?.find(({ id }) => id === metadata.selectedChannelId);
  return bufferProfileUrl(platform === "buffer" ? "x" : "threads", channel);
};
const connectBluesky = async () => {
  connectionBusy.value = "bsky";
  connectionError.value = "";
  try {
    await $fetch("/api/connections/bsky", { method: "POST", body: blueskyForm });
    blueskyForm.appPassword = "";
    await refreshConnections();
  } catch (error) {
    connectionError.value =
      error instanceof Error ? error.message : "Unable to connect Bluesky.";
  } finally {
    connectionBusy.value = "";
  }
};

const connectBuffer = async () => {
  connectionBusy.value = "buffer";
  connectionError.value = "";
  try {
    await $fetch("/api/connections/buffer", {
      method: "POST",
      body: { apiKey: bufferApiKey.value },
    });
    bufferApiKey.value = "";
    await refreshConnections();
  } catch (error) {
    connectionError.value =
      error instanceof Error ? error.message : "Unable to connect Buffer.";
  } finally {
    connectionBusy.value = "";
  }
};

const connectThreads = async () => {
  connectionBusy.value = "threads";
  connectionError.value = "";
  try {
    await $fetch("/api/connections/threads", {
      method: "POST",
      body: { mode: threadsMode.value, credential: threadsCredential.value },
    });
    threadsCredential.value = "";
    await refreshConnections();
  } catch (error) {
    connectionError.value =
      error instanceof Error ? error.message : "Unable to connect Threads.";
  } finally {
    connectionBusy.value = "";
  }
};

const connectFarcaster = async (wallet: boolean) => {
  connectionBusy.value = "farcaster";
  connectionError.value = "";
  try {
    let body:
      | { token: string }
      | { authRequest: ReturnType<typeof createFarcasterAuthRequest>; signature: string };
    if (wallet) {
      const authRequest = createFarcasterAuthRequest();
      const { signWalletMessage } = await import(
        "../../../../packages/shared/src/utils/requests/lens"
      );
      const signature = await signWalletMessage(farcasterAuthMessage(authRequest));
      body = { authRequest, signature };
    } else {
      body = { token: farcasterToken.value };
    }
    await $fetch("/api/connections/farcaster", { method: "POST", body });
    farcasterToken.value = "";
    await refreshConnections();
  } catch (error) {
    connectionError.value =
      error instanceof Error ? error.message : "Unable to connect Farcaster.";
  } finally {
    connectionBusy.value = "";
  }
};

const connectMastodon = async () => {
  connectionBusy.value = "mastodon";
  connectionError.value = "";
  try {
    await $fetch("/api/connections/mastodon", {
      method: "POST",
      body: { instance: mastodonForm.instance, token: mastodonForm.token },
    });
    mastodonForm.token = "";
    await refreshConnections();
  } catch (error) {
    connectionError.value =
      error instanceof Error ? error.message : "Unable to connect Mastodon.";
  } finally {
    connectionBusy.value = "";
  }
};

const beginMastodon = async () => {
  connectionBusy.value = "mastodon";
  connectionError.value = "";
  try {
    mastodonPending.value = await $fetch("/api/connections/mastodon/begin", {
      method: "POST",
      body: { instance: mastodonForm.instance },
    });
  } catch (error) {
    connectionError.value =
      error instanceof Error ? error.message : "Unable to start Mastodon authorization.";
  } finally {
    connectionBusy.value = "";
  }
};

const finishMastodon = async () => {
  if (!mastodonPending.value) return;
  connectionBusy.value = "mastodon";
  connectionError.value = "";
  try {
    await $fetch("/api/connections/mastodon/finish", {
      method: "POST",
      body: { state: mastodonPending.value.state, code: mastodonForm.code },
    });
    mastodonForm.code = "";
    mastodonPending.value = undefined;
    await refreshConnections();
  } catch (error) {
    connectionError.value =
      error instanceof Error ? error.message : "Unable to finish Mastodon authorization.";
  } finally {
    connectionBusy.value = "";
  }
};

const changeThreadsChannel = async (event: Event) => {
  const channelId = (event.target as HTMLSelectElement).value;
  if (!channelId) return;
  connectionBusy.value = "threads";
  connectionError.value = "";
  try {
    await $fetch("/api/connections/threads/channel", {
      method: "POST",
      body: { channelId },
    });
    await refreshConnections();
  } catch (error) {
    connectionError.value =
      error instanceof Error ? error.message : "Unable to select the Threads channel.";
  } finally {
    connectionBusy.value = "";
  }
};

const refreshThreadsChannels = async () => {
  connectionBusy.value = "threads";
  connectionError.value = "";
  try {
    await $fetch("/api/connections/threads/refresh", { method: "POST" });
    await refreshConnections();
  } catch (error) {
    connectionError.value =
      error instanceof Error ? error.message : "Unable to refresh Threads channels.";
  } finally {
    connectionBusy.value = "";
  }
};

const connectStorage = async () => {
  connectionBusy.value = "storage";
  connectionError.value = "";
  try {
    await $fetch("/api/connections/storage", { method: "POST", body: storageForm });
    storageForm.accessKeyId = "";
    storageForm.secretAccessKey = "";
    await refreshConnections();
  } catch (error) {
    connectionError.value =
      error instanceof Error ? error.message : "Unable to connect storage.";
  } finally {
    connectionBusy.value = "";
  }
};

const changeBufferChannel = async (event: Event) => {
  const channelId = (event.target as HTMLSelectElement).value;
  if (!channelId) return;
  connectionBusy.value = "buffer";
  connectionError.value = "";
  try {
    await $fetch("/api/connections/buffer/channel", {
      method: "POST",
      body: { channelId },
    });
    await refreshConnections();
  } catch (error) {
    connectionError.value =
      error instanceof Error ? error.message : "Unable to select the X channel.";
  } finally {
    connectionBusy.value = "";
  }
};

const refreshBuffer = async () => {
  connectionBusy.value = "buffer";
  connectionError.value = "";
  try {
    await $fetch("/api/connections/buffer/refresh", { method: "POST" });
    await refreshConnections();
  } catch (error) {
    connectionError.value =
      error instanceof Error ? error.message : "Unable to refresh Buffer channels.";
  } finally {
    connectionBusy.value = "";
  }
};

const beginLensConnect = async () => {
  connectionBusy.value = "lens";
  lensError.value = "";
  try {
    const lens = await import("../../../../packages/shared/src/utils/requests/lens");
    lensChoices.value = await lens.getLensAccounts();
  } catch (error) {
    lensError.value =
      error instanceof Error ? error.message : "Unable to connect a Lens wallet.";
  } finally {
    connectionBusy.value = "";
  }
};

const connectLensAccount = async (account: LensAvailableAccount) => {
  if (!lensChoices.value) return;
  connectionBusy.value = "lens";
  lensError.value = "";
  try {
    const lens = await import("../../../../packages/shared/src/utils/requests/lens");
    const storage = await import(
      "../../../../packages/shared/src/utils/requests/local-posting-storage"
    );
    const store = {
      theme: "light",
      userData: {
        account: "",
        signature: "",
        address: "",
        authToken: "",
        avatar: "",
        weight: 0,
        fid: "",
        connected: {
          farcaster: false,
          lens: false,
          bsky: false,
          threads: false,
          mastodon: false,
        },
      },
      $subscribe: () => () => undefined,
    };
    await lens.connectLens(store, lensChoices.value.walletAddress, account);
    const session = await storage.getStoredLensAuthSession();
    if (!session) throw new Error("Lens did not create an authentication session.");
    await $fetch("/api/connections/lens", { method: "POST", body: session });
    await storage.clearLensAuthSession();
    lensChoices.value = undefined;
    await refreshConnections();
  } catch (error) {
    lensError.value =
      error instanceof Error ? error.message : "Unable to save the Lens connection.";
  } finally {
    connectionBusy.value = "";
  }
};

const disconnect = async (platform: string) => {
  connectionBusy.value = platform;
  connectionError.value = "";
  try {
    await $fetch(`/api/connections/${platform}`, { method: "DELETE" });
    selectedPlatforms.value = selectedPlatforms.value.filter(
      (selected) => selected !== platform
    );
    emit("selectionChange");
    await refreshConnections();
  } catch (error) {
    connectionError.value =
      error instanceof Error ? error.message : "Unable to remove the connection.";
  } finally {
    connectionBusy.value = "";
  }
};
const shortAddress = (address?: string) =>
  address ? `${address.slice(0, 4)}...${address.slice(-4)}` : "";
</script>

<template>
<section class="space-y-6">
        <p
          v-if="connectionError"
          role="alert"
          class="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {{ connectionError }}
        </p>
        <p v-if="orderError" role="alert" class="text-sm text-red-600">
          {{ orderError }}
        </p>
        <fieldset :disabled="demo" class="min-w-0">
        <div ref="connectionList" class="grid gap-4 md:grid-cols-3">
          <div v-for="platform in connectionOrder" :key="platform" class="relative">
            <ConnectionOrderHandle
              :label="CONNECTION_LABELS[platform]"
              @keydown="keyboardMove(platform, $event)"
            />
            <article
              v-if="platform === 'mastodon'"
              class="surface flex h-full flex-col p-5"
            >
              <div class="flex items-center gap-3">
                <span
                  class="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-800"
                >
                  <UIcon name="simple-icons:mastodon" class="size-5" />
                </span>
                <h2 class="font-semibold text-slate-950">Mastodon</h2>
              </div>
              <template v-if="isConnected('mastodon')">
                <p class="muted mt-4 text-sm">
                  Connected as @{{ connectionFor("mastodon")?.metadata.username }}
                </p>
                <a
                  v-if="connectedProfileUrl('mastodon')"
                  :href="connectedProfileUrl('mastodon')"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="mt-2 text-sm text-indigo-600 underline"
                  >Open Mastodon profile</a
                >
                <UButton
                  class="mt-4"
                  color="neutral"
                  variant="outline"
                  :loading="connectionBusy === 'mastodon'"
                  @click="disconnect('mastodon')"
                  >Disconnect</UButton
                >
              </template>
              <template v-else>
                <p class="muted mt-4 text-sm">
                  Enter your instance and connect with an access token or authorize this
                  app.
                </p>
                <UInput
                  v-model="mastodonForm.instance"
                  class="mt-4 w-full"
                  type="url"
                  placeholder="https://mastodon.social"
                  aria-label="Mastodon instance URL"
                  :disabled="!!mastodonPending"
                />
                <template v-if="!mastodonPending">
                  <form class="mt-3 space-y-3" @submit.prevent="connectMastodon">
                    <UInput
                      v-model="mastodonForm.token"
                      class="w-full"
                      type="password"
                      placeholder="Access token"
                      autocomplete="new-password"
                      required
                    />
                    <UButton type="submit" block :loading="connectionBusy === 'mastodon'"
                      >Connect token</UButton
                    >
                  </form>
                  <UButton
                    class="mt-3"
                    block
                    color="neutral"
                    variant="outline"
                    :loading="connectionBusy === 'mastodon'"
                    @click="beginMastodon"
                    >Authorize with Mastodon</UButton
                  >
                </template>
                <form v-else class="mt-3 space-y-3" @submit.prevent="finishMastodon">
                  <a
                    :href="mastodonPending.authorizationUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="text-sm text-indigo-600 underline"
                    >Open Mastodon authorization</a
                  >
                  <p class="muted text-xs">
                    Authorize the app, then paste the displayed code below.
                  </p>
                  <UInput
                    v-model="mastodonForm.code"
                    class="w-full"
                    placeholder="Authorization code"
                    autocomplete="off"
                    required
                  />
                  <UButton type="submit" block :loading="connectionBusy === 'mastodon'"
                    >Finish connection</UButton
                  >
                  <UButton
                    block
                    color="neutral"
                    variant="outline"
                    @click="mastodonPending = undefined"
                    >Cancel</UButton
                  >
                </form>
              </template>
            </article>
            <article
              v-if="platform === 'farcaster'"
              class="surface flex h-full flex-col p-5"
            >
              <div class="flex items-center gap-3">
                <span
                  class="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-800"
                >
                  <UIcon name="simple-icons:farcaster" class="size-5" />
                </span>
                <h2 class="font-semibold text-slate-950">Farcaster</h2>
              </div>
              <template v-if="isConnected('farcaster')">
                <p class="muted mt-4 text-sm">
                  Connected as @{{ connectionFor("farcaster")?.metadata.username }}
                </p>
                <a
                  v-if="connectedProfileUrl('farcaster')"
                  :href="connectedProfileUrl('farcaster')"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="mt-2 text-sm text-indigo-600 underline"
                  >Open Farcaster profile</a
                >
                <UButton
                  class="mt-4"
                  color="neutral"
                  variant="outline"
                  :loading="connectionBusy === 'farcaster'"
                  @click="disconnect('farcaster')"
                  >Disconnect</UButton
                >
              </template>
              <template v-else>
                <p class="muted mt-4 text-sm">
                  Paste a Farcaster token or sign with the wallet that owns your FID.
                  Wallet login requests a 1,000-day token with access to your account, not
                  just posting. Disconnecting here does not revoke it.
                </p>
                <form class="mt-4 space-y-3" @submit.prevent="connectFarcaster(false)">
                  <UInput
                    v-model="farcasterToken"
                    class="w-full"
                    placeholder="Farcaster token"
                    type="password"
                    autocomplete="new-password"
                    required
                  />
                  <UButton type="submit" block :loading="connectionBusy === 'farcaster'"
                    >Connect token</UButton
                  >
                </form>
                <UButton
                  class="mt-3"
                  block
                  color="neutral"
                  variant="outline"
                  :loading="connectionBusy === 'farcaster'"
                  @click="connectFarcaster(true)"
                  >Connect wallet</UButton
                >
              </template>
            </article>
            <article v-if="platform === 'bsky'" class="surface flex h-full flex-col p-5">
              <div class="flex items-center gap-3">
                <span
                  class="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-800"
                >
                  <UIcon name="simple-icons:bluesky" class="size-5" />
                </span>
                <h2 class="font-semibold text-slate-950">Bluesky</h2>
              </div>
              <p class="muted mt-4 text-sm">
                {{
                  isConnected("bsky")
                    ? `Connected as @${connectionFor("bsky")?.metadata.handle}`
                    : "Use a Bluesky app password; your account password is never needed."
                }}
              </p>
              <a
                v-if="connectedProfileUrl('bsky')"
                :href="connectedProfileUrl('bsky')"
                target="_blank"
                rel="noopener noreferrer"
                class="mt-2 text-sm text-indigo-600 underline"
                >Open Bluesky profile</a
              >
              <form
                v-if="!isConnected('bsky')"
                class="mt-4 space-y-3"
                @submit.prevent="connectBluesky"
              >
                <UInput
                  v-model="blueskyForm.identifier"
                  class="w-full"
                  placeholder="Handle or email"
                  autocomplete="username"
                  required
                />
                <UInput
                  v-model="blueskyForm.appPassword"
                  class="w-full"
                  placeholder="App password"
                  type="password"
                  autocomplete="new-password"
                  required
                />
                <UButton type="submit" block :loading="connectionBusy === 'bsky'"
                  >Connect Bluesky</UButton
                >
              </form>
              <UButton
                v-else
                class="mt-4"
                color="neutral"
                variant="outline"
                :loading="connectionBusy === 'bsky'"
                @click="disconnect('bsky')"
              >
                Disconnect
              </UButton>
            </article>
            <article v-if="platform === 'x'" class="surface flex h-full flex-col p-5">
              <div class="flex items-center gap-3">
                <span
                  class="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-800"
                >
                  <UIcon name="simple-icons:x" class="size-5" />
                </span>
                <h2 class="font-semibold text-slate-950">X via Buffer</h2>
              </div>
              <p class="muted mt-4 text-sm">
                {{
                  isConnected("buffer")
                    ? "Connected. Channel discovery is cached until you refresh."
                    : "Connect Buffer with your API key, then choose an X channel."
                }}
              </p>
              <form
                v-if="!isConnected('buffer')"
                class="mt-4 space-y-3"
                @submit.prevent="connectBuffer"
              >
                <UInput
                  v-model="bufferApiKey"
                  class="w-full"
                  placeholder="Buffer API key"
                  type="password"
                  autocomplete="new-password"
                  required
                />
                <UButton type="submit" block :loading="connectionBusy === 'buffer'"
                  >Connect Buffer</UButton
                >
              </form>
              <div v-else class="mt-4 space-y-3">
                <select
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  :value="connectionFor('buffer')?.metadata.selectedChannelId"
                  :disabled="connectionBusy === 'buffer'"
                  aria-label="Select X channel"
                  @change="changeBufferChannel"
                >
                  <option
                    v-for="channel in connectionFor('buffer')?.metadata.channels || []"
                    :key="channel.id"
                    :value="channel.id"
                  >
                    {{ channel.displayName || channel.name }}
                  </option>
                </select>
                <p class="muted text-xs">
                  Cached
                  {{ connectionFor('buffer')?.metadata.channelsCachedAt
                  ? new Date(connectionFor('buffer')!.metadata.channelsCachedAt!).toLocaleString()
                  : 'channel list' }}
                </p>
                <a
                  v-if="connectedProfileUrl('buffer')"
                  :href="connectedProfileUrl('buffer')"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="block text-sm text-indigo-600 underline"
                  >Open X profile</a
                >
                <div class="flex gap-2">
                  <UButton
                    class="flex-1"
                    color="neutral"
                    variant="outline"
                    :loading="connectionBusy === 'buffer'"
                    @click="refreshBuffer"
                    >Refresh channels</UButton
                  >
                  <UButton
                    color="neutral"
                    variant="outline"
                    :loading="connectionBusy === 'buffer'"
                    @click="disconnect('buffer')"
                    >Disconnect</UButton
                  >
                </div>
              </div>
            </article>
            <article v-if="platform === 'lens'" class="surface flex h-full flex-col p-5">
              <div class="flex items-center gap-3">
                <span
                  class="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-800"
                >
                  <span class="lens-icon"><img :src="'/lens.svg'" alt="" /></span>
                </span>
                <h2 class="font-semibold text-slate-950">Lens</h2>
              </div>
              <p class="muted mt-4 flex-1 text-sm">
                {{
                  isConnected("lens")
                    ? connectionFor("lens")?.metadata.accountHandle ||
                      connectionFor("lens")?.metadata.accountName ||
                      shortAddress(connectionFor("lens")?.metadata.accountAddress)
                    : "Sign in with your wallet. LocalCrosspost uses Palus's Lens app ID and enables Signless."
                }}
              </p>
              <p v-if="isConnected('lens')" class="muted mt-1 text-xs">
                {{ shortAddress(connectionFor("lens")?.metadata.accountAddress) }}
              </p>
              <a
                v-if="connectedProfileUrl('lens')"
                :href="connectedProfileUrl('lens')"
                target="_blank"
                rel="noopener noreferrer"
                class="mt-2 text-sm text-indigo-600 underline"
                >Open Lens profile</a
              >
              <div v-if="isConnected('lens')" class="mt-4">
                <UButton
                  color="neutral"
                  variant="outline"
                  :loading="connectionBusy === 'lens'"
                  @click="disconnect('lens')"
                >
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
                  <img
                    v-if="account.avatarUrl"
                    :src="account.avatarUrl"
                    alt=""
                    class="size-9 rounded-full object-cover"
                  />
                  <span
                    v-else
                    class="flex size-9 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold"
                  >
                    {{
                      (account.handle || account.name || "L").slice(0, 1).toUpperCase()
                    }}
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="block truncate text-sm font-semibold text-slate-800">{{
                      account.handle || account.name || shortAddress(account.address)
                    }}</span>
                    <span class="block text-xs text-slate-500">{{
                      shortAddress(account.address)
                    }}</span>
                  </span>
                  <UIcon name="i-lucide-arrow-right" class="size-4 text-slate-400" />
                </button>
                <UButton
                  class="w-full"
                  color="neutral"
                  variant="outline"
                  :disabled="connectionBusy === 'lens'"
                  @click="lensChoices = undefined"
                >
                  Cancel
                </UButton>
              </div>
              <UButton
                v-else
                class="mt-4"
                color="neutral"
                variant="outline"
                :loading="connectionBusy === 'lens'"
                @click="beginLensConnect"
              >
                Connect Lens
              </UButton>
              <p v-if="lensError" role="alert" class="mt-3 text-sm text-red-600">
                {{ lensError }}
              </p>
            </article>
            <article
              v-if="platform === 'threads'"
              class="surface flex h-full flex-col p-5"
            >
              <div class="flex items-center gap-3">
                <span
                  class="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-800"
                >
                  <UIcon name="simple-icons:threads" class="size-5" />
                </span>
                <h2 class="font-semibold text-slate-950">Threads</h2>
              </div>
              <template v-if="!isConnected('threads')">
                <p class="muted mt-4 text-sm">
                  Connect a Meta tester token or a Threads channel through Buffer.
                </p>
                <form class="mt-4 space-y-3" @submit.prevent="connectThreads">
                  <select
                    v-model="threadsMode"
                    aria-label="Threads connection method"
                    class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="direct">Official Threads API</option>
                    <option value="buffer">Buffer</option>
                  </select>
                  <p v-if="threadsMode === 'direct'" class="muted text-xs">
                    Add and accept a Threads tester in your Meta app, then generate a
                    long-lived token in the Threads dashboard. Media posts require
                    temporary storage.
                  </p>
                  <UInput
                    v-model="threadsCredential"
                    class="w-full"
                    :placeholder="
                      threadsMode === 'direct'
                        ? 'Long-lived tester token'
                        : 'Buffer API key'
                    "
                    type="password"
                    autocomplete="new-password"
                    required
                  />
                  <UButton type="submit" block :loading="connectionBusy === 'threads'"
                    >Connect Threads</UButton
                  >
                </form>
              </template>
              <template v-else>
                <p class="muted mt-4 text-sm">
                  {{
                    connectionFor("threads")?.metadata.mode === "direct"
                      ? `Connected as @${
                          connectionFor("threads")?.metadata.username
                        } via Threads API`
                      : "Connected via Buffer. Channels are cached until refreshed."
                  }}
                </p>
                <a
                  v-if="connectedProfileUrl('threads')"
                  :href="connectedProfileUrl('threads')"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="mt-2 text-sm text-indigo-600 underline"
                  >Open Threads profile</a
                >
                <select
                  v-if="connectionFor('threads')?.metadata.mode === 'buffer'"
                  class="mt-3 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  :value="connectionFor('threads')?.metadata.selectedChannelId"
                  :disabled="connectionBusy === 'threads'"
                  aria-label="Select Threads channel"
                  @change="changeThreadsChannel"
                >
                  <option
                    v-for="channel in connectionFor('threads')?.metadata.channels || []"
                    :key="channel.id"
                    :value="channel.id"
                  >
                    {{ channel.displayName || channel.name }}
                  </option>
                </select>
                <div class="mt-4 flex gap-2">
                  <UButton
                    v-if="connectionFor('threads')?.metadata.mode === 'buffer'"
                    color="neutral"
                    variant="outline"
                    :loading="connectionBusy === 'threads'"
                    @click="refreshThreadsChannels"
                    >Refresh channels</UButton
                  >
                  <UButton
                    color="neutral"
                    variant="outline"
                    :loading="connectionBusy === 'threads'"
                    @click="disconnect('threads')"
                    >Disconnect</UButton
                  >
                </div>
              </template>
            </article>
          </div>
        </div>

        <section class="surface mt-6 p-6">
          <div class="flex items-center gap-3">
            <span class="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-800">
              <UIcon name="i-lucide-hard-drive" class="size-5" />
            </span>
            <h2 class="text-lg font-semibold text-slate-950">Temporary media storage</h2>
          </div>
          <p class="muted mt-2 text-sm">
            Connect one S3-compatible bucket for integrations that need a temporary
            downloadable URL. Configure a lifecycle rule for the
            <code>localcrosspost/</code> prefix to expire objects within seven days;
            disconnecting does not delete existing objects.
          </p>
          <template v-if="isConnected('storage')">
            <p class="mt-4 text-sm">
              {{ connectionFor("storage")?.metadata.provider?.toUpperCase() }}:
              {{ connectionFor("storage")?.metadata.bucket }}
            </p>
            <UButton
              class="mt-3"
              color="neutral"
              variant="outline"
              :loading="connectionBusy === 'storage'"
              @click="disconnect('storage')"
              >Disconnect storage</UButton
            >
          </template>
          <form
            v-else
            class="mt-4 grid gap-3 md:grid-cols-2"
            @submit.prevent="connectStorage"
          >
            <label class="text-sm"
              >Provider
              <select
                v-model="storageForm.provider"
                class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              >
                <option value="s3">AWS S3</option>
                <option value="r2">Cloudflare R2</option>
                <option value="tigris">Tigris</option>
                <option value="oci">Oracle Cloud (OCI)</option>
              </select>
            </label>
            <label class="text-sm"
              >S3-compatible HTTPS endpoint<UInput
                v-model="storageForm.endpoint"
                class="mt-1 w-full"
                placeholder="https://account.r2.cloudflarestorage.com"
                required
            /></label>
            <label class="text-sm"
              >Region<UInput
                v-model="storageForm.region"
                class="mt-1 w-full"
                placeholder="auto"
                required
            /></label>
            <label class="text-sm"
              >Bucket<UInput v-model="storageForm.bucket" class="mt-1 w-full" required
            /></label>
            <label class="text-sm"
              >Access key ID<UInput
                v-model="storageForm.accessKeyId"
                class="mt-1 w-full"
                autocomplete="off"
                required
            /></label>
            <label class="text-sm"
              >Secret access key<UInput
                v-model="storageForm.secretAccessKey"
                class="mt-1 w-full"
                type="password"
                autocomplete="new-password"
                required
            /></label>
            <UButton type="submit" :loading="connectionBusy === 'storage'"
              >Connect storage</UButton
            >
          </form>
        </section>
        </fieldset>
</section>
</template>
