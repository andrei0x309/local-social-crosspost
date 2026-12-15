<template>
  <ion-page>
    <ion-header>
      <ion-toolbar>
        <ion-title><span class="flex items-center gap-2"><img src="/assets/icon/icon.png" alt="" class="h-9 w-9 rounded-lg" />LocalCrosspost</span></ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <main class="mx-auto max-w-2xl py-4">
        <section v-show="activeTab === 'crosspost'" id="crosspost-panel" role="tabpanel" aria-labelledby="crosspost-tab">
          <h1 class="mb-2 text-2xl font-semibold">Cross-post from your device</h1>
          <p class="mb-4 text-sm text-stone-400">
            Posts are sent directly to your selected connected providers.
          </p>
          <ion-button expand="block" :disabled="!canCrossPost || !connectionsReady" @click="openComposer">
            Create post
          </ion-button>
          <p v-if="connectionsReady && !canCrossPost" class="mt-3 text-center text-sm text-stone-400">
            Connect Bluesky, Lens, or X in the Connections tab to start posting.
          </p>
        </section>
        <section v-show="activeTab === 'connections'" id="connections-panel" role="tabpanel" aria-labelledby="connections-tab">
        <h1 class="mb-2 text-2xl font-semibold">Connections</h1>
        <p class="mb-6 text-sm text-stone-400">
          Connect Bluesky, Lens, or X through Buffer. Provider credentials stay on this device.
        </p>
        <div v-if="!connectionsReady">
          <p class="mb-3 text-sm text-stone-400">{{ connectionLoadError || "Loading connections…" }}</p>
          <ion-button v-if="connectionLoadError" @click="loadConnections">Retry</ion-button>
        </div>
        <template v-else>
        <ion-card>
          <ion-card-header>
            <ion-card-title class="flex items-center gap-2"><img src="/assets/icon/bluesky.svg" alt="" class="h-6 w-6" />Bluesky</ion-card-title>
            <ion-card-subtitle>
              {{
                isBskyConnected
                  ? "Connected on this device"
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
              Your API key and selected X channel are stored on this device.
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
            <p class="mb-3 text-sm text-stone-400">Configure your bucket to expire the localcrosspost/ prefix within seven days. Disconnecting does not remove uploaded files. Credentials stay on this device.</p>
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
        </template>
        </section>
        <section v-show="activeTab === 'about'" id="about-panel" role="tabpanel" aria-labelledby="about-tab">
          <h1 class="mb-4 text-2xl font-semibold">About LocalCrosspost</h1>
          <p class="mb-4 text-sm text-stone-300">
            LocalCrosspost preserves the cross-posting feature of the discontinued legacy Yup product.
            It is an independent, local-first app and does not require the old Yup service.
          </p>
          <h2 class="mb-2 text-lg font-medium">How to use it</h2>
          <ol class="list-decimal space-y-2 pl-5 text-sm text-stone-300">
            <li>Open Connections and connect the platforms you want to use. X requires a Buffer API key and a connected X channel.</li>
            <li>Open Cross-post, tap Create post, choose your platforms, and write your post. Add supported media if you like.</li>
            <li>Publish and check the result for each platform. Your connections remain on this device.</li>
          </ol>
          <p class="mt-4 text-sm text-stone-400">
            Android encrypts connection secrets using the device's secure storage. Browser previews use unencrypted local storage.
            Temporary storage is optional and requires a bucket lifecycle rule.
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
    <ion-footer>
      <nav class="mobile-tabs" role="tablist" aria-label="App sections">
        <button v-for="tab in tabs" :id="`${tab.id}-tab`" :key="tab.id" type="button" role="tab"
          :aria-selected="activeTab === tab.id" :aria-controls="`${tab.id}-panel`"
          :class="{ active: activeTab === tab.id }" @click="activeTab = tab.id">
          <ion-icon :icon="tab.icon" aria-hidden="true" />
          <span>{{ tab.label }}</span>
        </button>
      </nav>
    </ion-footer>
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
  IonFooter,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonPage,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToast,
  IonToolbar,
} from "@ionic/vue";
import { chatbubbleEllipsesOutline, linkOutline, informationCircleOutline } from "ionicons/icons";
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
const tabs = [
  { id: "crosspost", label: "Cross-post", icon: chatbubbleEllipsesOutline },
  { id: "connections", label: "Connections", icon: linkOutline },
  { id: "about", label: "About", icon: informationCircleOutline },
] as const;
const activeTab = ref<(typeof tabs)[number]["id"]>("crosspost");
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
const connectionsReady = ref(false);
const connectionLoadError = ref("");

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

const loadConnections = async () => {
  connectionLoadError.value = "";
  try {
    await restoreLocalPostingConnections(store);
    isBskyConnected.value = !!store.userData.connected?.bsky;
    isLensConnected.value = !!store.userData.connected?.lens;
    lensAccount.value = await getStoredLensAccountProfile() ?? null;
    lensAddress.value = lensAccount.value?.address || "";
    bufferConnection.value = await getStoredBufferConnection() ?? null;
    try {
      storageConnection.value = await getStoredStorageConnection() ?? null;
      storageUnreadable.value = false;
    } catch (error) {
      storageUnreadable.value = true;
      showToast(error instanceof Error ? error.message : "Could not read the storage connection.");
    }
    selectedBufferChannelId.value = bufferConnection.value?.selectedChannelId ?? "";
    isXConnected.value = !!bufferConnection.value?.channels.some(
      (channel) => channel.id === bufferConnection.value?.selectedChannelId
    );
    connectionsReady.value = true;
  } catch (error) {
    console.error("Could not load connections:", error);
    connectionLoadError.value = error instanceof Error ? error.message : "Could not load saved connections.";
    showToast(`Could not load saved connections: ${connectionLoadError.value}`);
  }
};
onMounted(loadConnections);

const connectStorage = async () => {
  isConnectingStorage.value = true;
  try {
    await connectStoredStorage({ ...storageForm });
    storageConnection.value = await getStoredStorageConnection() ?? null;
    storageForm.accessKeyId = "";
    storageForm.secretAccessKey = "";
    showToast("Connected temporary storage.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Could not connect storage.");
  } finally {
    isConnectingStorage.value = false;
  }
};

const disconnectStorage = async () => {
  try {
    await disconnectStoredStorage();
    storageConnection.value = null;
    storageUnreadable.value = false;
    showToast("Disconnected storage. Existing objects are not deleted.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Could not disconnect storage.");
  }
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

const disconnectX = async () => {
  try {
    await disconnectBuffer();
    bufferConnection.value = null;
    selectedBufferChannelId.value = "";
    isXConnected.value = false;
    if (store.userData.connected) store.userData.connected.x = false;
    showToast("Disconnected Buffer on this device.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Could not disconnect Buffer.");
  }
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

const changeBufferChannel = async (event: CustomEvent<{ value: unknown }>) => {
  const channelId = event.detail.value;
  if (typeof channelId !== "string") {
    showToast("Choose an X channel.");
    return;
  }
  selectedBufferChannelId.value = channelId;
  try {
    bufferConnection.value = await selectBufferChannel(channelId);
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
.mobile-tabs { display: flex; padding-bottom: var(--ion-safe-area-bottom, 0); background: var(--ion-toolbar-background, #1f1f1f); border-top: 1px solid var(--ion-color-step-150, #383838); }
.mobile-tabs button { display: flex; flex: 1; flex-direction: column; align-items: center; gap: 2px; padding: 8px 4px; background: transparent; color: var(--ion-color-step-600, #999); font-size: 12px; }
.mobile-tabs button.active { color: var(--ion-color-primary); }
.mobile-tabs ion-icon { font-size: 23px; }
</style>
