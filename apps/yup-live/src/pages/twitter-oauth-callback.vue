<template>
  <main class="mx-auto max-w-xl p-8 text-center">
    <h1 class="mb-4 text-2xl font-semibold">X account connection</h1>
    <p aria-live="polite">{{ message }}</p>
    <button
      class="mt-6 rounded bg-stone-700 px-5 py-2 hover:bg-stone-600"
      @click="router.push('/')"
    >
      Return to Yup Live
    </button>
  </main>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { useMainStore } from "@/store/main";
import { completeTwitterOAuth } from "shared/src/utils/requests/twitter";

const message = ref("Finishing X authorization…");
const router = useRouter();
const store = useMainStore();

onMounted(async () => {
  try {
    const username = await completeTwitterOAuth(window.location.href, store);
    message.value = `Connected to X as @${username}.`;
  } catch (error) {
    console.error("X OAuth callback failed", error);
    message.value = error instanceof Error ? error.message : "X authorization failed.";
  } finally {
    window.history.replaceState({}, document.title, window.location.pathname);
  }
});
</script>
