<template>
  <ion-page>
    <ion-header>
      <ion-toolbar>
        <ion-title>Yup Live</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <main class="mx-auto max-w-2xl py-4">
        <h1 class="mb-2 text-2xl font-semibold">Cross-post from your device</h1>
        <p class="mb-6 text-sm text-stone-400">
          Connect Bluesky and X, then publish to either account. Your sessions are stored
          locally on this device.
        </p>

        <ion-card>
          <ion-card-header>
            <ion-card-title>Bluesky</ion-card-title>
            <ion-card-subtitle>
              {{ isBskyConnected ? "Connected on this device" : "Connect with an app password" }}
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
            <ion-card-title>X</ion-card-title>
            <ion-card-subtitle>
              {{ isTwitterConnected ? "Connected on this device" : "Connect using X OAuth" }}
            </ion-card-subtitle>
          </ion-card-header>
          <ion-card-content>
            <ion-button
              v-if="!isTwitterConnected"
              expand="block"
              :disabled="isConnectingTwitter"
              @click="connectTwitter"
            >
              {{ isConnectingTwitter ? "Connecting…" : "Connect X" }}
            </ion-button>
            <ion-button
              v-else
              fill="outline"
              :disabled="isDisconnectingTwitter"
              @click="disconnectTwitter"
            >
              Disconnect
            </ion-button>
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
            Connect Bluesky or X to start posting.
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
import { computed, defineAsyncComponent, onMounted, ref } from "vue";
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
  IonTitle,
  IonToast,
  IonToolbar,
} from "@ionic/vue";
import { Browser } from "@capacitor/browser";
import { useMainStore, openPostModal } from "@/store/main";
import {
  connectBlueSky,
  disconnectBlueSky,
  LOCAL_POSTING_PLATFORMS,
  restoreLocalPostingConnections,
} from "shared/src/utils/requests/bsky";
import { linkTwitter, unlinkTwitter } from "shared/src/utils/requests/twitter";

const CrossPostModal = defineAsyncComponent(() => import("@/views/CrossPostModal.vue"));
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
const toastOpen = ref(false);
const toastMessage = ref("");

const showToast = (message: string) => {
  toastMessage.value = message;
  toastOpen.value = true;
};

onMounted(() => {
  restoreLocalPostingConnections(store);
  isBskyConnected.value = !!store.userData.connected?.bsky;
});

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

const connectTwitter = async () => {
  isConnectingTwitter.value = true;
  const result = await linkTwitter({
    redirectUri:
      import.meta.env.VITE_X_MOBILE_REDIRECT_URI || "yuplive://oauth/twitter",
    openUrl: (url) => Browser.open({ url }),
  });
  if (result.error) {
    showToast(result.msg);
    isConnectingTwitter.value = false;
  } else {
    isConnectingTwitter.value = false;
  }
};

const disconnectTwitter = async () => {
  isDisconnectingTwitter.value = true;
  const result = await unlinkTwitter(store);
  showToast(result.msg);
  isDisconnectingTwitter.value = false;
};

const openComposer = () => {
  openPostModal({
    state: store,
    platforms: LOCAL_POSTING_PLATFORMS,
  });
};
</script>
