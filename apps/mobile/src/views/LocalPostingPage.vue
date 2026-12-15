<template>
  <ion-page>
    <ion-header>
      <ion-toolbar>
        <ion-title><span class="flex items-center gap-2"><img src="/assets/icon/icon.png" alt="" class="h-9 w-9 rounded-lg" />LocalCrosspost</span></ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <main class="mx-auto max-w-2xl py-4">
        <h1 class="mb-2 text-2xl font-semibold">Cross-post from your device</h1>
        <p class="mb-6 text-sm text-stone-400">
          Connect Bluesky, Lens, or X through Buffer, then publish from this device.
          Provider credentials stay on this device.
        </p>

        <ion-card>
          <ion-card-header>
            <ion-card-title class="flex items-center gap-2"><img src="/assets/icon/bluesky.svg" alt="" class="h-6 w-6" />Bluesky</ion-card-title>
            <ion-card-subtitle>
              {{
                isBskyConnected
                  ? "Connected on this device. If you connected before this update, disconnect and reconnect once to save your app password for session recovery."
                  : "Connect with an app password"
              }}
            </ion-card-subtitle>
          </ion-card-header>
          <ion-card-content>
            <form v-if="!isBskyConnected" @submit.prevent="connectBsky">
              <ion-item>
                <ion-input
                  v-model="bskyHandle"
                  label="Handle"
                  label-placement="stacked"
                  placeholder="you.bsky.social"
                  autocomplete="username"
                  required
                />
              </ion-item>
              <ion-item class="mb-4">
                <ion-input
                  v-model="bskyAppPassword"
                  label="App password"
                  label-placement="stacked"
                  type="password"
                  autocomplete="current-password"
                  required
                />
              </ion-item>
              <ion-button expand="block" :disabled="isConnectingBsky" type="submit">
                {{ isConnectingBsky ? "Connecting…" : "Connect Bluesky" }}
              </ion-button>
            </form>
            <ion-button
              v-else
              fill="outline"
              :disabled="isDisconnectingBsky"
              @click="disconnectBsky"
            >
              Disconnect
            </ion-button>
          </ion-card-content>
        </ion-card>

        <ion-card>
          <ion-card-header>
            <ion-card-title class="flex items-center gap-2"><span class="lens-icon-mobile"><img src="/assets/icon/lens.svg" alt="" /></span>Lens</ion-card-title>
            <ion-card-subtitle>
              {{ isLensConnected ? "Connected account" : "Connect a wallet to publish to Lens Chain" }}
            </ion-card-subtitle>
          </ion-card-header>
          <ion-card-content>
            <div v-if="isLensConnected" class="mb-4 flex items-center gap-3">
              <div class="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-stone-700 text-lg">
                <img
                  v-if="lensAccount?.avatarUrl"
                  :src="lensAccount.avatarUrl"
                  alt=""
                  class="h-full w-full object-cover"
                  @error="clearLensAvatar(lensAccount)"
                />
                <span v-else>{{ lensAccount ? lensAccountInitial(lensAccount) : "L" }}</span>
              </div>
              <div class="min-w-0">
                <p class="font-medium">{{ lensAccount ? lensAccountLabel(lensAccount) : "Lens account" }}</p>
                <p class="text-sm text-stone-400">{{ shortLensAddress(lensAddress) }}</p>
              </div>
            </div>
            <p v-if="!isLensConnected" class="mb-4 text-sm text-stone-400">
              Connect your wallet, choose a Lens account, and sign in. The wallet signs
              the authentication challenge and one-time Signless setup; posts are then
              submitted without transaction signatures. WalletConnect is used when no
              wallet is injected into the app.
            </p>
            <fieldset v-if="lensAccounts.length > 1" class="mb-4 space-y-2">
              <legend class="mb-2">Lens account</legend>
              <label
                v-for="account in lensAccounts"
                :key="account.address"
                class="flex cursor-pointer items-center gap-3 rounded border p-3"
                :class="selectedLensAccount === account.address ? 'border-blue-400 bg-stone-800' : 'border-stone-600'"
              >
                <input
                  v-model="selectedLensAccount"
                  class="accent-blue-500"
                  type="radio"
                  name="lens-account"
                  :value="account.address"
                />
                <div class="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-stone-700">
                  <img
                    v-if="account.avatarUrl"
                    :src="account.avatarUrl"
                    alt=""
                    class="h-full w-full object-cover"
                    @error="clearLensAvatar(account)"
                  />
                  <span v-else>{{ lensAccountInitial(account) }}</span>
                </div>
                <div class="min-w-0">
                  <p class="truncate font-medium">{{ lensAccountLabel(account) }}</p>
                  <p class="text-sm text-stone-400">{{ shortLensAddress(account.address) }}</p>
                </div>
              </label>
            </fieldset>
            <ion-button
              :fill="isLensConnected ? 'outline' : 'solid'"
              expand="block"
              :disabled="isConnectingLens || isDisconnectingLens"
              @click="isLensConnected ? disconnectLensAccount() : connectLensAccount()"
            >
              {{
                isConnectingLens
                  ? "Connecting…"
                  : isDisconnectingLens
                    ? "Disconnecting…"
                    : isLensConnected
                      ? "Disconnect"
                      : lensAccounts.length
                        ? "Sign in to Lens"
                        : "Connect Lens wallet"
              }}
            </ion-button>
          </ion-card-content>
        </ion-card>

        <ion-card>
          <ion-card-header>
            <ion-card-title class="flex items-center gap-2"><img src="/assets/icon/x.svg" alt="" class="h-6 w-6" />X via Buffer</ion-card-title>
            <ion-card-subtitle>
              {{ isXConnected ? "Connected on this device" : "Connect an X channel using your Buffer API key" }}
            </ion-card-subtitle>
          </ion-card-header>
          <ion-card-content>
            <form v-if="!isXConnected" @submit.prevent="connectX">
              <ion-item class="mb-4">
                <ion-input
                  v-model="bufferApiKey"
                  label="Buffer API key"
                  label-placement="stacked"
                  type="password"
                  autocomplete="off"
                  required
                />
              </ion-item>
              <ion-button expand="block" :disabled="isConnectingBuffer" type="submit">
                {{ isConnectingBuffer ? "Connecting…" : "Connect X" }}
              </ion-button>
            </form>
            <template v-else>
              <ion-item class="mb-4">
                <ion-select
                  v-model="selectedBufferChannelId"
                  label="X channel"
                  label-placement="stacked"
                  @ion-change="changeBufferChannel"
                >
                  <ion-select-option
                    v-for="channel in bufferConnection?.channels ?? []"
                    :key="channel.id"
                    :value="channel.id"
                  >
                    {{ channel.displayName || channel.name }}
                  </ion-select-option>
                </ion-select>
              </ion-item>
              <ion-button
                class="mb-2"
                expand="block"
                fill="outline"
                :disabled="isRefreshingBuffer"
                @click="refreshBufferChannelsList"
              >
                {{ isRefreshingBuffer ? "Refreshing…" : "Refresh channels" }}
              </ion-button>
              <ion-button expand="block" fill="outline" @click="disconnectX">
                Disconnect
              </ion-button>
            </template>
            <p class="mt-4 text-xs text-stone-400">
              Your API key and selected X channel are stored unencrypted on this device.
              Android uses native HTTPS directly to Buffer; browser requests use the
              CORS relay, which does not store the key. Media uploads to X use native HTTPS on Android.
            </p>
          </ion-card-content>
        </ion-card>

        <ion-card>
          <ion-card-header>
            <ion-card-title>Temporary media storage</ion-card-title>
            <ion-card-subtitle>One S3-compatible provider per device</ion-card-subtitle>
          </ion-card-header>
          <ion-card-content>
            <p class="mb-3 text-sm text-stone-400">Configure your bucket to expire the localcrosspost/ prefix within seven days. Disconnecting does not remove uploaded files. Credentials are stored unencrypted on this device.</p>
            <template v-if="storageConnection || storageUnreadable">
              <p v-if="storageConnection">{{ storageConnection.provider.toUpperCase() }}: {{ storageConnection.bucket }}</p>
              <p v-else>The saved storage connection could not be read. Disconnect it before reconnecting.</p>
              <ion-button fill="outline" @click="disconnectStorage">Disconnect storage</ion-button>
            </template>
            <form v-else @submit.prevent="connectStorage">
              <ion-item><ion-select v-model="storageForm.provider" label="Provider" label-placement="stacked"><ion-select-option value="s3">AWS S3</ion-select-option><ion-select-option value="r2">Cloudflare R2</ion-select-option><ion-select-option value="tigris">Tigris</ion-select-option><ion-select-option value="oci">Oracle Cloud (OCI)</ion-select-option></ion-select></ion-item>
              <ion-item><ion-input v-model="storageForm.endpoint" label="HTTPS endpoint" label-placement="stacked" placeholder="https://account.r2.cloudflarestorage.com" required /></ion-item>
              <ion-item><ion-input v-model="storageForm.region" label="Region" label-placement="stacked" required /></ion-item>
              <ion-item><ion-input v-model="storageForm.bucket" label="Bucket" label-placement="stacked" required /></ion-item>
              <ion-item><ion-input v-model="storageForm.accessKeyId" label="Access key ID" label-placement="stacked" required /></ion-item>
              <ion-item><ion-input v-model="storageForm.secretAccessKey" label="Secret access key" label-placement="stacked" type="password" required /></ion-item>
              <ion-button class="mt-4" expand="block" type="submit" :disabled="isConnectingStorage">{{ isConnectingStorage ? "Connecting…" : "Connect storage" }}</ion-button>
            </form>
          </ion-card-content>
        </ion-card>

        <section class="mt-6 rounded-lg border border-stone-700 p-4">
          <h2 class="mb-2 text-xl font-medium">Cross-post</h2>
          <p class="mb-4 text-sm text-stone-400">
            Posts are sent directly to the connected providers. Choose which account
            receives each post.
          </p>
          <ion-button expand="block" :disabled="!canCrossPost" @click="openComposer">
            Create post
          </ion-button>
          <p v-if="!canCrossPost" class="mt-3 text-center text-sm text-stone-400">
            Connect Bluesky, Lens, or X to start posting.
          </p>
        </section>
      </main>
      <ion-toast
        :is-open="toastOpen"
        :message="toastMessage"
        :duration="5000"
        @didDismiss="toastOpen = false"
      />
      <CrossPostModal :openModal="false" />
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, reactive, ref } from "vue";
import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardSubtitle,
  IonCardTitle,
  IonContent,
  IonHeader,
  IonInput,
  IonItem,
  IonPage,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToast,
  IonToolbar,
} from "@ionic/vue";
import { useMainStore, openPostModal } from "@/store/main";
import {
  connectBlueSky,
  disconnectBlueSky,
  LOCAL_POSTING_PLATFORMS,
  restoreLocalPostingConnections,
} from "shared/src/utils/requests/bsky";
import { getStoredLensAccountProfile } from "shared/src/utils/requests/local-posting-storage";
import {
  connectBuffer,
  disconnectBuffer,
  getStoredBufferConnection,
  refreshBufferChannels,
  selectBufferChannel,
  type BufferConnection,
} from "shared/src/utils/requests/buffer";
import { connectStoredStorage, disconnectStoredStorage, getStoredStorageConnection, type StorageConnection } from "shared/src/utils/requests/object-storage";

type LensAddress = `0x${string}`;
interface LensAccountIdentity {
  address: string;
  handle?: string;
  name?: string;
  avatarUrl?: string;
}
interface LensAccountChoice extends LensAccountIdentity {
  address: LensAddress;
  owner: LensAddress;
}

const CrossPostModal = defineAsyncComponent(() => import("@/views/CrossPostModal.vue"));
const store = useMainStore();
const bskyHandle = ref("");
const bskyAppPassword = ref("");
const isConnectingBsky = ref(false);
const isDisconnectingBsky = ref(false);
const isBskyConnected = ref(false);
const isConnectingLens = ref(false);
const isDisconnectingLens = ref(false);
const isLensConnected = ref(false);
const isXConnected = ref(false);
const isConnectingBuffer = ref(false);
const isRefreshingBuffer = ref(false);
const bufferApiKey = ref("");
const bufferConnection = ref<BufferConnection | null>(null);
const storageConnection = ref<StorageConnection | null>(null);
const storageUnreadable = ref(false);
const storageForm = reactive<StorageConnection>({ provider: "r2", endpoint: "", region: "auto", bucket: "", accessKeyId: "", secretAccessKey: "" });
const isConnectingStorage = ref(false);
const selectedBufferChannelId = ref("");
const lensAddress = ref("");
const lensAccount = ref<LensAccountIdentity | null>(null);
const lensWalletAddress = ref<LensAddress | "">("");
const lensAccounts = ref<LensAccountChoice[]>([]);
const selectedLensAccount = ref("");
const canCrossPost = computed(() => isBskyConnected.value || isLensConnected.value || isXConnected.value);
const settingsModal = ref(false);
const toastOpen = ref(false);
const toastMessage = ref("");

const showToast = (message: string) => {
  toastMessage.value = message;
  toastOpen.value = true;
};

const lensAccountLabel = (account: LensAccountIdentity) => {
  const handle = account.handle?.trim();
  if (handle) return handle.startsWith("@") ? handle : `@${handle}`;
  return account.name || "Lens account";
};
const lensAccountInitial = (account: LensAccountIdentity) =>
  (account.handle || account.name || "L").replace(/^@/, "").charAt(0).toUpperCase() || "L";
const shortLensAddress = (address: string) =>
  address.length > 8 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address;
const clearLensAvatar = (account?: LensAccountIdentity | null) => {
  if (account) account.avatarUrl = undefined;
};

onMounted(() => {
  restoreLocalPostingConnections(store);
  isBskyConnected.value = !!store.userData.connected?.bsky;
  isLensConnected.value = !!store.userData.connected?.lens;
  lensAccount.value = getStoredLensAccountProfile() ?? null;
  lensAddress.value = lensAccount.value?.address || "";
  bufferConnection.value = getStoredBufferConnection() ?? null;
  try {
    storageConnection.value = getStoredStorageConnection() ?? null;
  } catch (error) {
    storageUnreadable.value = true;
    showToast(error instanceof Error ? error.message : "Could not read the storage connection.");
  }
  selectedBufferChannelId.value = bufferConnection.value?.selectedChannelId ?? "";
  isXConnected.value = !!bufferConnection.value?.channels.some(
    (channel) => channel.id === bufferConnection.value?.selectedChannelId
  );
});

const connectStorage = async () => {
  isConnectingStorage.value = true;
  try {
    await connectStoredStorage({ ...storageForm });
    storageConnection.value = getStoredStorageConnection() ?? null;
    storageForm.accessKeyId = "";
    storageForm.secretAccessKey = "";
    showToast("Connected temporary storage.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Could not connect storage.");
  } finally {
    isConnectingStorage.value = false;
  }
};

const disconnectStorage = () => {
  disconnectStoredStorage();
  storageConnection.value = null;
  storageUnreadable.value = false;
  showToast("Disconnected storage. Existing objects are not deleted.");
};

const connectX = async () => {
  isConnectingBuffer.value = true;
  try {
    bufferConnection.value = await connectBuffer(bufferApiKey.value);
    bufferApiKey.value = "";
    selectedBufferChannelId.value = bufferConnection.value.selectedChannelId;
    isXConnected.value = true;
    if (store.userData.connected) store.userData.connected.x = true;
    showToast("Connected X through Buffer.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Could not connect X through Buffer.");
  } finally {
    isConnectingBuffer.value = false;
  }
};

const disconnectX = () => {
  disconnectBuffer();
  bufferConnection.value = null;
  selectedBufferChannelId.value = "";
  isXConnected.value = false;
  if (store.userData.connected) store.userData.connected.x = false;
  showToast("Disconnected Buffer on this device.");
};

const refreshBufferChannelsList = async () => {
  isRefreshingBuffer.value = true;
  try {
    bufferConnection.value = await refreshBufferChannels();
    selectedBufferChannelId.value = bufferConnection.value.selectedChannelId;
    showToast("X channels refreshed.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Could not refresh X channels.");
  } finally {
    isRefreshingBuffer.value = false;
  }
};

const changeBufferChannel = (event: CustomEvent<{ value: unknown }>) => {
  const channelId = event.detail.value;
  if (typeof channelId !== "string") {
    showToast("Choose an X channel.");
    return;
  }
  selectedBufferChannelId.value = channelId;
  try {
    bufferConnection.value = selectBufferChannel(channelId);
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Could not select the X channel.");
  }
};

const connectBsky = async () => {
  const connected = await connectBlueSky({
    store,
    bskyUser: bskyHandle.value,
    bskyAppPassword: bskyAppPassword.value,
    stackAlertError: showToast,
    stackAlertSuccess: showToast,
    isConnectedToBsky: isBskyConnected,
    isConnectToBsky: isConnectingBsky,
    settingsModal,
  });
  if (connected) bskyAppPassword.value = "";
};

const disconnectBsky = async () => {
  await disconnectBlueSky({
    store,
    stackAlertError: showToast,
    stackAlertSuccess: showToast,
    isDisconnectFromBlueSky: isDisconnectingBsky,
    isConnectedToBsky: isBskyConnected,
  });
};

const connectLensAccount = async () => {
  isConnectingLens.value = true;
  try {
    const { connectLens, getLensAccounts } = await import("shared/src/utils/requests/lens");
    if (!lensAccounts.value.length) {
      const choices = await getLensAccounts();
      lensWalletAddress.value = choices.walletAddress;
      lensAccounts.value = choices.accounts;
      const firstAccount = choices.accounts[0];
      if (!firstAccount) throw new Error("No Lens accounts are available for this wallet.");
      selectedLensAccount.value = firstAccount.address;
      if (choices.accounts.length > 1) return;
    }
    const selectedAccount = lensAccounts.value.find(
      (account) => account.address === selectedLensAccount.value
    );
    if (!selectedAccount) throw new Error("Choose a Lens account before signing in.");
    if (!lensWalletAddress.value) throw new Error("Connect a wallet before signing in.");
    lensAddress.value = await connectLens(store, lensWalletAddress.value, selectedAccount);
    lensAccount.value = selectedAccount;
    isLensConnected.value = true;
    showToast(
      `Connected ${lensAccountLabel(selectedAccount)} (${shortLensAddress(lensAddress.value)}). Signless is enabled.`
    );
    lensAccounts.value = [];
    selectedLensAccount.value = "";
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Could not connect the Lens wallet.");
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
    lensAccount.value = null;
    isLensConnected.value = false;
    lensAccounts.value = [];
    selectedLensAccount.value = "";
    showToast("Disconnected the Lens wallet on this device.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Could not disconnect the Lens wallet.");
  } finally {
    isDisconnectingLens.value = false;
  }
};

const openComposer = () => {
  openPostModal({
    state: store,
    platforms: LOCAL_POSTING_PLATFORMS,
  });
};
</script>

<style scoped>
.lens-icon-mobile { display: inline-block; width: 31px; height: 20px; overflow: hidden; }
.lens-icon-mobile img { width: 80px; max-width: none; filter: brightness(0) invert(1); }
</style>
