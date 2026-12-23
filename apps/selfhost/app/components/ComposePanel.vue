<script setup lang="ts">
import { getMaxCharCount } from "../../../../packages/shared/src/utils/requests/crossPost";
import type { TPlatform } from "../../../../packages/shared/src/types/web3-posting";

const toSharedPlatform = (platform: string): TPlatform =>
  (platform === "buffer" ? "x" : platform) as TPlatform;

const activeCharLimit = computed(() =>
  selectedPlatforms.value.length
    ? getMaxCharCount(selectedPlatforms.value.map(toSharedPlatform))
    : 10000
);

const platformCharLimit = (platform: string) =>
  getMaxCharCount([toSharedPlatform(platform)]);

const props = defineProps<{
  connectedPlatforms: string[];
  demo: boolean;
  preferenceBusy: boolean;
  preferenceReady: boolean;
  preferenceError: string;
}>();
defineEmits<{ selectionChange: []; retryPreference: [] }>();
const selectedPlatforms = defineModel<string[]>({ required: true });
const postText = ref("");
const mediaFiles = ref<File[]>([]);
const overrides = reactive<Record<string, { text: string; files: File[] }>>({});
const postBusy = ref(false);
const postError = ref("");
const postResults = ref<
  Array<{
    platform: string;
    state: "pending" | "success" | "failed";
    error?: string;
    warning?: string;
  }>
>([]);

const isConnected = (platform: string) => props.connectedPlatforms.includes(platform);
const platforms = [
  { id: "bsky", name: "Bluesky" },
  { id: "mastodon", name: "Mastodon" },
  { id: "buffer", name: "X via Buffer" },
  { id: "lens", name: "Lens" },
  { id: "threads", name: "Threads" },
  { id: "farcaster", name: "Farcaster" },
];
const platformName = (platform: string) =>
  platforms.find(({ id }) => id === platform)?.name || platform;
const setCustomized = (platform: string, enabled: boolean) => {
  if (enabled)
    overrides[platform] = { text: postText.value, files: [...mediaFiles.value] };
  else delete overrides[platform];
};
const retrying = computed(
  () =>
    postResults.value.some(({ state }) => state === "success") &&
    postResults.value.some(({ state }) => state === "failed")
);
const targets = computed(() =>
  retrying.value
    ? selectedPlatforms.value.filter((platform) =>
        postResults.value.some(
          (result) => result.platform === platform && result.state === "failed"
        )
      )
    : selectedPlatforms.value
);
const canPublish = computed(
  () =>
    targets.value.length > 0 &&
    targets.value.every(
      (platform) => (overrides[platform]?.text ?? postText.value).trim().length > 0
    )
);

const publishPost = async () => {
  if (!canPublish.value) return;
  postBusy.value = true;
  postError.value = "";
  const platformsToPost = [...targets.value];
  if (retrying.value) {
    postResults.value = postResults.value.map((result) =>
      platformsToPost.includes(result.platform)
        ? { platform: result.platform, state: "pending" }
        : result
    );
  } else {
    postResults.value = platformsToPost.map((platform) => ({
      platform,
      state: "pending",
    }));
  }
  try {
    await Promise.all(
      platformsToPost.map(async (platform) => {
        const body = new FormData();
        body.append("text", overrides[platform]?.text ?? postText.value);
        body.append("platforms", platform);
        (overrides[platform]?.files ?? mediaFiles.value).forEach((file) =>
          body.append("media", file)
        );
        const index = postResults.value.findIndex(
          (result) => result.platform === platform
        );
        try {
          const response = await $fetch<{
            results: Array<{
              platform: string;
              ok: boolean;
              error?: string;
              post?: { warning?: string };
            }>;
          }>("/api/posts", { method: "POST", body });
          const result = response.results.find((item) => item.platform === platform);
          if (!result)
            throw new Error(
              "The server did not confirm the result. Check the platform before retrying."
            );
          postResults.value[index] = {
            platform,
            state: result.ok ? "success" : "failed",
            error: result.error,
            warning: result.post?.warning,
          };
        } catch (error) {
          postResults.value[index] = {
            platform,
            state: "failed",
            error: `Could not confirm the result. Check the platform before retrying. ${
              error instanceof Error ? error.message : ""
            }`,
          };
        }
      })
    );
    if (postResults.value.every(({ state }) => state === "success")) {
      postText.value = "";
      mediaFiles.value = [];
      for (const platform of Object.keys(overrides)) delete overrides[platform];
    }
  } finally {
    postBusy.value = false;
  }
};

const addMediaFiles = (event: Event, platform?: string) => {
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files || []);
  if (files.length > 10) {
    postError.value = "Attach no more than 10 files.";
    input.value = "";
    return;
  }
  if (files.some((file) => file.size > 100 * 1024 * 1024)) {
    postError.value = "Each file must be 100 MB or smaller.";
    input.value = "";
    return;
  }
  if (platform && overrides[platform]) overrides[platform].files = files;
  else mediaFiles.value = files;
  postError.value = "";
};

const removeMediaFile = (index: number, platform?: string) => {
  if (platform && overrides[platform])
    overrides[platform].files = overrides[platform].files.filter(
      (_, fileIndex) => fileIndex !== index
    );
  else mediaFiles.value = mediaFiles.value.filter((_, fileIndex) => fileIndex !== index);
};
</script>

<template>
  <section class="surface mx-auto max-w-3xl p-6 sm:p-8">
    <fieldset :disabled="demo || postBusy" class="min-w-0">
      <div class="mb-6">
        <h2 class="text-xl font-semibold text-slate-950">Compose a post</h2>
        <p class="muted mt-1 text-sm">
          Choose the connected platforms where you want to publish.
        </p>
      </div>
      <UTextarea
        v-model="postText"
        class="w-full"
        :rows="7"
        placeholder="What would you like to share?"
      />
      <p
        class="mt-1 text-right text-xs"
        :class="postText.length > activeCharLimit ? 'text-red-600' : 'muted'"
      >
        {{ postText.length }} / {{ activeCharLimit.toLocaleString() }}
      </p>
      <p class="muted mt-2 text-sm">
        Threads API media uses temporary storage (JPEG/PNG up to 8 MB, MP4/MOV up to 100
        MB) and can take several minutes to process. Farcaster accepts up to two images or
        videos. Bluesky and Lens currently accept images only.
      </p>
      <div class="mt-5 flex flex-wrap gap-4">
        <label
          v-for="platform in platforms"
          :key="platform.id"
          class="flex items-center gap-2 text-sm text-slate-700"
        >
          <input
            v-model="selectedPlatforms"
            type="checkbox"
            :value="platform.id"
            :disabled="!isConnected(platform.id) || preferenceBusy || !preferenceReady"
            class="size-4 accent-indigo-600"
            @change="$emit('selectionChange')"
          />
          {{ platform.name }}
          <span v-if="!isConnected(platform.id)" class="text-xs text-slate-400"
            >(not connected)</span
          >
        </label>
      </div>
      <p v-if="preferenceError" role="alert" class="mt-3 text-sm text-red-600">
        {{ preferenceError }}
        <button type="button" class="underline" @click="$emit('retryPreference')">
          Retry
        </button>
      </p>
      <div v-if="selectedPlatforms.length" class="mt-5 space-y-3">
        <p class="muted text-sm">
          Optionally customize a copy for each platform. Later changes to the common post
          do not change customized copies.
        </p>
        <div
          v-for="platform in selectedPlatforms"
          :key="platform"
          class="rounded-lg border border-slate-200 p-3"
        >
          <label class="flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              :checked="!!overrides[platform]"
              @change="setCustomized(platform, ($event.target as HTMLInputElement).checked)"
            />
            Customize {{ platformName(platform) }}
          </label>
          <div v-if="overrides[platform]" class="mt-3 space-y-3">
            <UTextarea
              v-model="postText"
              class="w-full"
              :rows="7"
              placeholder="What would you like to share?"
            />
            <p
              class="mt-1 text-right text-xs"
              :class="postText.length > activeCharLimit ? 'text-red-600' : 'muted'"
            >
              {{ postText.length }} / {{ activeCharLimit.toLocaleString() }}
            </p>
            <label class="block text-sm"
              >Replace media for {{ platformName(platform) }}
              <input
                class="mt-1 block w-full text-sm"
                type="file"
                accept="image/*,video/*,.pdf"
                multiple
                @change="addMediaFiles($event, platform)"
              />
            </label>
            <ul class="space-y-1">
              <li
                v-for="(file, index) in overrides[platform].files"
                :key="`${file.name}-${index}`"
                class="flex justify-between gap-2 text-sm"
              >
                <span class="truncate">{{ file.name }}</span>
                <button
                  type="button"
                  class="text-red-600"
                  :aria-label="`Remove ${file.name} from ${platformName(platform)}`"
                  @click="removeMediaFile(index, platform)"
                >
                  Remove
                </button>
              </li>
            </ul>
          </div>
        </div>
      </div>
      <div class="mt-5 flex flex-wrap items-center justify-between gap-4">
        <label
          class="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-indigo-700 hover:text-indigo-900"
        >
          <UIcon name="i-lucide-paperclip" class="size-4" />
          Attach media
          <input
            class="sr-only"
            type="file"
            accept="image/*,video/*,.pdf"
            multiple
            @change="addMediaFiles"
          />
        </label>
        <UButton :loading="postBusy" :disabled="!canPublish" @click="publishPost">{{
          retrying ? "Retry failed platforms" : "Publish"
        }}</UButton>
      </div>
      <ul v-if="mediaFiles.length" class="mt-4 space-y-2">
        <li
          v-for="(file, index) in mediaFiles"
          :key="`${file.name}-${index}`"
          class="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm"
        >
          <span class="truncate text-slate-700"
            >{{ file.name }}
            <span class="text-slate-400">({{ Math.ceil(file.size / 1024) }} KB)</span>
          </span>
          <button
            type="button"
            class="ml-3 text-slate-500 hover:text-red-600"
            :aria-label="`Remove ${file.name}`"
            @click="removeMediaFile(index)"
          >
            <UIcon name="i-lucide-x" class="size-4" />
          </button>
        </li>
      </ul>
      <p v-if="postError" role="alert" class="mt-4 text-sm text-red-600">
        {{ postError }}
      </p>
      <div v-if="postResults.length" class="mt-5 space-y-2" aria-live="polite">
        <p
          v-for="result in postResults"
          :key="result.platform"
          class="rounded-lg p-3 text-sm"
          :class="
            result.state === 'success'
              ? 'bg-emerald-50 text-emerald-800'
              : result.state === 'failed'
              ? 'bg-red-50 text-red-700'
              : 'bg-slate-100'
          "
        >
          {{
            result.state === "pending"
              ? `Posting to ${platformName(result.platform)}…`
              : result.state === "success"
              ? `Post succeeded on ${platformName(result.platform)}.`
              : `Post failed on ${platformName(result.platform)}: ${
                  result.error || "Unknown error."
                }`
          }}
          {{ result.warning }}
        </p>
        <p v-if="retrying" class="muted text-sm">
          Successful platforms will not be posted again. Check failed platforms before
          retrying if the result was uncertain.
        </p>
        <UButton
          v-if="retrying && !postBusy"
          color="neutral"
          variant="outline"
          @click="postResults = []"
          >Start a new post</UButton
        >
      </div>
    </fieldset>
  </section>
</template>
