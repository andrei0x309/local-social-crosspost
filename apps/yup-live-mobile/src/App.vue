<template>
  <ion-app id="root">
    <ion-page>
      <ion-router-outlet />

      <ion-toast
        :key="toastMsg"
        :is-open="toastState"
        :message="toastMsg"
        :duration="4550"
        @didDismiss="toastState = false"
      ></ion-toast>
      <ion-loading
        :key="`loading-${loading}`"
        :is-open="loading"
        message="Please wait..."
        :duration="5000"
      >
      </ion-loading>
    </ion-page>
  </ion-app>
  <AlertStack
    :useAlertStack="useAlertStack"
    :setAlertStack="setAlertStack"
    :mobile="true"
  />
</template>

<script setup lang="ts">
import { useMainStore, openPostModal } from "@/store/main";
import {
  IonApp,
  IonRouterOutlet,
  actionSheetController,
  IonToast,
  IonPage,
  IonLoading,
  useBackButton,
} from "@ionic/vue";
import { ref, onBeforeMount, onBeforeUnmount } from "vue";
import { SendIntent } from "send-intent";
import { arrowDownOutline, addCircleOutline } from "ionicons/icons";
import { isAndroid } from "@/utils/capacitor";
import { restoreLocalPostingConnections } from "shared/src/utils/requests/bsky";
import AlertStack from "components/functional/alertStack.vue";
import { setAlertStack, useAlertStack } from "@/store/alert-store";
import { App } from "@capacitor/app";
import { completeTwitterOAuth } from "shared/src/utils/requests/twitter";

const store = useMainStore();
const toastState = ref(false);
const toastMsg = ref("");
const loading = ref(false);
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const promisePostResolved = ref((_a: unknown) => {});
let twitterOAuthUrlListener: { remove: () => Promise<void> } | undefined;
let handledTwitterOAuthUrl: string | undefined;

const handleTwitterOAuthUrl = async (url: string) => {
  if (handledTwitterOAuthUrl === url) return;
  let callbackUrl: URL;
  try {
    callbackUrl = new URL(url);
  } catch {
    return;
  }
  if (
    callbackUrl.protocol !== "yuplive:" ||
    callbackUrl.hostname !== "oauth" ||
    callbackUrl.pathname !== "/twitter"
  ) return;
  handledTwitterOAuthUrl = url;
  try {
    const username = await completeTwitterOAuth(url, store);
    openToast(`Connected to X as @${username}.`);
  } catch (error) {
    console.error("X OAuth callback failed", error);
    openToast(error instanceof Error ? error.message : "X authorization failed.");
  }
};

store.$subscribe(async (newValue) => {
  if (newValue?.openPostModal === false) {
    promisePostResolved.value(1);
  }
});

const openToast = (msg: string) => {
  toastState.value = true;
  toastMsg.value = msg;
};

onBeforeUnmount(() => {
  void twitterOAuthUrlListener?.remove();
});

const presentActionSheet = async (url: string) => {
  const urlSub = url.length > 50 ? `${url.substring(0, 50)}…` : url;
  const actionSheet = await actionSheetController.create({
    header: "Share link",
    subHeader: urlSub,
    buttons: [
      {
        text: "Create cross-post",
        role: "newPost",
        icon: addCircleOutline,
        data: {
          action: "newPost",
        },
      },
      {
        text: "Cancel",
        role: "cancel",
        icon: arrowDownOutline,
        data: {
          action: "cancel",
        },
      },
    ],
  });

  await actionSheet.present();

  const res = await actionSheet.onDidDismiss();
  if (res?.data?.action) {
    switch (res.data.action) {
      case "newPost": {
        restoreLocalPostingConnections(store);
        if (!store.userData.connected?.bsky && !store.userData.connected?.twitter) {
          openToast("Connect Bluesky or X before sharing links.");
          SendIntent.finish();
          return;
        }
        await openPostModal({
          state: store,
          shareLink: url,
        });
        await new Promise((resolve) => {
          promisePostResolved.value = resolve;
        });
        break;
      }
    }
  }
  SendIntent.finish();
};

if (isAndroid()) {
  SendIntent.checkSendIntentReceived()
    .then(async (result) => {
      if (result?.url) {
        await presentActionSheet(result.url);
      } else {
        openToast("This share type is not supported.");
        SendIntent.finish();
      }
    })
    .catch((error: unknown) => {
      console.error("Could not read the Android share intent", error);
    });
}

onBeforeMount(async () => {
  loading.value = true;
  if (isAndroid()) {
    twitterOAuthUrlListener = await App.addListener("appUrlOpen", ({ url }) =>
      handleTwitterOAuthUrl(url)
    );
    const launchUrl = await App.getLaunchUrl();
    if (launchUrl?.url) await handleTwitterOAuthUrl(launchUrl.url);
  }
  restoreLocalPostingConnections(store);
  useBackButton(99, () => {
    App.minimizeApp();
  });
  loading.value = false;
});
</script>

<style lang="scss">
html {
  --glass-menu-bg: #fafafa7a;
  --glassTxt: #222;
  --post-card-bg: #f9f9f93b;
}

html.dark,
body.dark {
  --glassTxt: aliceblue;
  --glass-menu-bg: #14141463;
  --post-card-bg: #2626263b;
}

.gradient-text {
  background-color: #ca4246;
  background-image: linear-gradient(
    -90deg,
    #ca4246 0.666%,
    #ca4246 45.666%,
    #f18f43 40.333%,
    #f18f43 60%,
    #829641 66.666%,
    #829641 75.333%,
    #3b7a57 83.333%
  );
  font-size: 1.3rem;

  background-size: 100%;
  background-repeat: repeat;
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  animation: rainbow-text-simple-animation-rev 0.75s ease forwards;
}

.gradient-text:hover {
  animation: rainbow-text-simple-animation 0.5s ease-in forwards;
}

@keyframes rainbow-text-simple-animation-rev {
  0% {
    background-size: 650%;
  }
  40% {
    background-size: 650%;
  }
  100% {
    background-size: 100%;
  }
}

@keyframes rainbow-text-simple-animation {
  0% {
    background-size: 100%;
  }
  80% {
    background-size: 650%;
  }
  100% {
    background-size: 650%;
  }
}

.titleToolbar {
  font-weight: bolder;
  font-size: 1.4rem;
  text-align: center;
  margin-bottom: 0;
  display: block;
  margin-left: auto;
  margin-right: auto;
  cursor: pointer;
  display: inline;
}

@keyframes blink {
  0% {
    opacity: 0.1;
  }
  30% {
    opacity: 1;
  }
  100% {
    opacity: 0.1;
  }
}

@keyframes fadein {
  from {
    opacity: 0;
  }

  to {
    opacity: 1;
  }
}

.view-btn {
  font-size: 0.7rem;
  border: 1px solid #949d9d;
  border-radius: 0.3rem;
  padding: 0.1rem 0.2rem;
}
.view-btn:hover {
  background-color: #383838;
}

.glassCard {
  margin-top: 1rem;
  background-color: var(--glass-menu-bg);
  padding: 2rem;
  border-radius: 1rem;
  filter: grayscale(0.1);
  background: linear-gradient(
      234deg,
      rgba(80, 76, 76, 0.1411764706),
      rgba(24, 24, 24, 0.5490196078)
    ),
    linear-gradient(39deg, rgba(98, 92, 92, 0.2117647059), rgba(32, 31, 31, 0.5607843137));
  color: aliceblue;
  box-shadow: 2px 2px #2b2d2e;
}

.blink {
  animation: blink 0.9s infinite;
}

@keyframes blink {
  0% {
    opacity: 0;
  }
  50% {
    opacity: 0.5;
  }

  100% {
    opacity: 1;
  }
}
</style>
