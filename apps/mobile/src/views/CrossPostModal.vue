<template>
  <div>
    <ion-modal
      :is-open="openPostModal"
      :can-dismiss="!isSendPost"
      @didDismiss="sendClose"
    >
      <ion-header>
        <ion-toolbar>
          <ion-title>{{ localReplyTo ? "Reply" : "Create post" }}</ion-title>
          <ion-buttons slot="end">
            <ion-button :disabled="isSendPost" @click="sendClose">Cancel</ion-button>
            <button
              :disabled="isSendPost"
              class="bg-stone-600 border-0 py-2 px-6 text-white focus:outline-none hover:bg-stone-700 rounded text-[0.8rem]"
              @click="doSendPost"
            >
              <BtnSpinner v-if="isSendPost" class="inline mr-2" />Send
            </button>
          </ion-buttons>
        </ion-toolbar>
      </ion-header>
      <ion-content class="ion-padding">
        <section class="body-font relative">
          <div class="container cross-post px-1 py-2 mx-auto flex">
            <div class="composer-card rounded-lg p-4 flex flex-col w-full relative">
              <div>
                <fieldset v-if="userPlatforms.length" class="platform-grid mb-4">
                  <legend class="mb-2 text-sm">Post to</legend>
                  <ion-checkbox
                    v-for="platform of userPlatforms"
                    :key="platform"
                    :value="platform"
                    :checked="postPlatforms.includes(platform)"
                    :disabled="isSendPost"
                    mode="ios"
                    label-placement="end"
                    @ion-change="updatePostPlatforms"
                  >
                    <span>{{ platformName(platform) }}</span>
                  </ion-checkbox>
                </fieldset>
                <details class="composer-help mb-3 text-xs">
                  <summary>Media and posting limits</summary>
                  Posts are sent from this device. X posts use the selected Buffer
                  channel. Threads API media requires temporary storage. Threads accepts
                  JPEG/PNG up to 8 MB and MP4/MOV up to 100 MB, and can take several
                  minutes. Farcaster accepts up to two images or videos. Bluesky and Lens
                  accept images only.
                </details>
                <div class="relative mb-4">
                  <Alert
                    :key="postErrorKey"
                    :hidden="!postError.length"
                    :message="postError"
                    title="Error"
                    :type="postErrorType"
                    class="mb-4"
                    :timeout="36000"
                  />
                </div>
                <div
                  v-if="postingResults.length"
                  class="mb-4 space-y-2"
                  aria-live="polite"
                >
                  <p
                    v-for="result in postingResults"
                    :key="result.platform"
                    class="text-sm"
                  >
                    {{
                      result.state === "pending"
                        ? `Posting to ${platformName(result.platform)}…`
                        : result.state === "success"
                        ? `Post succeeded on ${platformName(result.platform)}.`
                        : `Post failed on ${platformName(result.platform)}: ${
                            result.message
                          }`
                    }}
                  </p>
                  <p v-if="hasPartialResults" class="text-xs">
                    Only failed platforms will be retried. Check the platform first if the
                    result was uncertain.
                  </p>
                  <button
                    v-if="hasPartialResults && !isSendPost"
                    type="button"
                    class="underline"
                    @click="postingResults = []"
                  >
                    Start a new post
                  </button>
                </div>
                <div v-for="(post, index) in posts" :key="index">
                  <label :for="`post${index}`" class="leading-7 text-sm">Content</label>
                  <pre
                    :id="`post${index}`"
                    editable
                    :contenteditable="!isSendPost"
                    placeholder="Write here..."
                    class="txt-box w-full bg-stone-200 text-gray-800 rounded border border-gray-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 h-36 text-base outline-none py-1 px-3 resize-none leading-6 transition-colors duration-200 ease-in-out"
                    @input="
                  (e: any) => {
                    post.postContent = e?.target?.textContent;
                    postContentCharCount[index] = post.postContent.length;
                  }
                "
                  ></pre>

                  <small
                    >Character limit: {{ postContentCharCount[index] }} /
                    {{ maxCharCount }}</small
                  >
                  <div v-if="post.images.length" class="flex">
                    <div
                      v-for="image of post.images"
                      :key="image.id"
                      class="flex flex-col items-center"
                    >
                      <video
                        v-if="image.isVideo"
                        :src="image.img"
                        class="max-w-20 max-h-20 mx-2"
                        controls
                      />
                      <img
                        v-else
                        :src="image.img"
                        alt=""
                        class="max-w-20 max-h-20 mx-2"
                      />
                      <button
                        class="bg-rose-700 border-0 p-1 mx-auto my-2 focus:outline-none hover:bg-rose-900 rounded text-[0.8rem]"
                        :disabled="isSendPost"
                        @click="deleteImage(image.id, index)"
                      >
                        <DeleteIcon class="inline w-6" />
                      </button>
                    </div>
                  </div>
                  <input
                    :ref="e => {
              if (e && posts[index]) {
                posts[index].fileInput = e as HTMLInputElement;
              }
            }"
                    type="file"
                    style="display: none"
                    accept="image/*,video/*"
                    @change="(f) => onFileUpload(f, index)"
                  />
                  <div>
                    <button
                      class="w-full bg-stone-600 mb-2 border-0 py-2 px-6 focus:outline-none hover:bg-stone-700 rounded text-[0.8rem]"
                      :disabled="isFileUploading || isSendPost"
                      @click="triggerFileInput(index)"
                    >
                      <BtnSpinner
                        v-if="isFileUploading"
                        class="inline w-4"
                      /><ImageUploadIcon class="inline w-4" />
                      Add image or video
                    </button>
                  </div>
                </div>
                <div v-if="postPlatforms.length" class="my-4 space-y-3">
                  <p class="text-xs text-gray-500">
                    Optionally customize a copy for each platform. Later changes to the
                    common post do not change customized copies.
                  </p>
                  <div
                    v-for="platform in postPlatforms"
                    :key="platform"
                    class="rounded border border-stone-500 p-3"
                  >
                    <label class="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        :checked="!!platformDrafts[platform]"
                        :disabled="isSendPost"
                        @change="togglePlatformDraft(platform, $event)"
                      />
                      Customize {{ platformName(platform) }}
                    </label>
                    <div
                      v-for="(draft, index) in platformDrafts[platform] || []"
                      :key="index"
                      class="mt-3 space-y-2"
                    >
                      <label class="block text-sm"
                        >{{ platformName(platform) }} content<span
                          v-if="posts.length > 1"
                        >
                          for post {{ index + 1 }}</span
                        >
                        <textarea
                          v-model="draft.postContent"
                          :disabled="isSendPost"
                          class="txt-box mt-1 w-full rounded border border-gray-300 bg-stone-200 p-2 text-gray-800"
                          rows="4"
                        />
                      </label>
                      <small
                        >Character limit: {{ draft.postContent.length }} /
                        {{ getMaxCharCount([platform]) }}</small
                      >
                      <div
                        v-for="image in draft.images"
                        :key="image.id"
                        class="flex items-center gap-2"
                      >
                        <video
                          v-if="image.isVideo"
                          :src="image.img"
                          class="max-h-20 max-w-20"
                          controls
                        />
                        <img v-else :src="image.img" alt="" class="max-h-20 max-w-20" />
                        <button
                          :disabled="isSendPost"
                          class="text-sm underline"
                          @click="deleteDraftImage(platform, index, image.id)"
                        >
                          Remove
                        </button>
                      </div>
                      <label class="block text-sm"
                        >Add image or video
                        <input
                          type="file"
                          accept="image/*,video/*"
                          :disabled="isSendPost || isFileUploading"
                          class="block w-full text-sm"
                          @change="addDraftFile(platform, index, $event)"
                        />
                      </label>
                    </div>
                  </div>
                </div>
                <div class="flex justify-between mb-2">
                  <button
                    v-if="!localReplyTo"
                    :disabled="isSendPost"
                    class="flex flex-1 items-center justify-center gap-2 mr-1 bg-stone-600 border-0 py-2 px-2 focus:outline-none hover:bg-stone-700 rounded text-[0.8rem]"
                    @click="addToThread"
                  >
                    <BtnSpinner v-if="isSendPost" class="w-4 shrink-0" /><AddIcon
                      class="w-4 shrink-0"
                    />
                    <span>{{
                      posts.length > 1 ? "Add post to thread" : "Create thread"
                    }}</span>
                  </button>
                  <button
                    v-if="posts.length > 1"
                    :disabled="isSendPost"
                    class="flex flex-1 items-center justify-center gap-2 ml-1 bg-stone-600 border-0 py-2 px-2 focus:outline-none hover:bg-stone-700 rounded text-[0.8rem]"
                    @click="substractFromThread"
                  >
                    <BtnSpinner v-if="isSendPost" class="w-4 shrink-0" /><SubstractIcon
                      class="w-4 shrink-0"
                    />
                    {{
                      posts.length === 2
                        ? "Convert To single Post"
                        : "Remove post from Thread"
                    }}
                  </button>
                </div>
                <button
                  :disabled="isSendPost || isFileUploading"
                  class="w-full bg-stone-600 border-0 py-2 px-6 focus:outline-none hover:bg-stone-700 rounded text-[0.8rem] mb-2"
                  @click="doSendPost"
                >
                  <BtnSpinner v-if="isSendPost" class="w-4 inline mr-1" /><SendIcon
                    class="w-4 inline mr-1"
                  />Send
                </button>
              </div>
            </div>
          </div>
        </section>
      </ion-content>
    </ion-modal>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent, ref, reactive, watch } from "vue";

import BtnSpinner from "icons/src/btnSpinner.vue";
import Alert from "components/functional/alert.vue";
import { useMainStore } from "@/store/main";
import { stackAlertSuccess, stackAlertWarning } from "@/store/alert-store";
import type { TPlatform, IReplyTo } from "shared/src/types/web3-posting";
import ImageUploadIcon from "icons/src/imageUpload.vue";
import {
  mediaUpload,
  sendPost,
  PLATFORMS,
  sendThread,
} from "shared/src/utils/requests/web3-posting";
import { LOCAL_POSTING_PLATFORMS } from "shared/src/utils/requests/bsky";
import DeleteIcon from "icons/src/delete.vue";
import {
  IonModal,
  IonContent,
  IonHeader,
  IonToolbar,
  IonTitle,
  IonButtons,
  IonButton,
  IonCheckbox,
} from "@ionic/vue";
import { getMaxCharCount } from "shared/src/utils/requests/crossPost";
import SendIcon from "icons/src/send.vue";
import { wait } from "shared/src/utils/time";
import { mobilePreferences } from "@/utils/preferences";
import AddIcon from "icons/src/add.vue";
import SubstractIcon from "icons/src/substract.vue";

export default defineComponent({
  name: "CrossPost",
  components: {
    BtnSpinner,
    Alert,
    ImageUploadIcon,
    DeleteIcon,
    IonModal,
    IonContent,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonCheckbox,
    SendIcon,
    AddIcon,
    SubstractIcon,
  },
  props: {
    crossPost: {
      type: Boolean,
      required: false,
      default: false,
    },
    openModal: {
      type: Boolean,
      required: false,
      default: false,
    },
    crossPostShare: {
      type: Boolean,
      required: false,
      default: false,
    },
  },
  emits: ["success", "update:openModal"],
  setup(props, ctx) {
    const openPostModal = ref(props.openModal);
    const postError = ref("");
    const postErrorKey = ref(0);
    const postErrorType = ref("error");
    const isSendPost = ref(false);
    const store = useMainStore();
    const intialPlatforms = ref(store.openPostPlatforms ?? PLATFORMS);
    const userPlatforms = ref(
      LOCAL_POSTING_PLATFORMS.filter((p) => store.userData?.connected?.[p])
    );
    const postPlatforms = ref(
      (intialPlatforms.value ?? PLATFORMS).filter((p) => userPlatforms.value.includes(p))
    );
    const localReplyTo = ref(store.openPostModalReply);
    const isFileUploading = ref(false);

    const posts = reactive([
      {
        images: [] as (Partial<Record<TPlatform, File>> & {
          img: string;
          id: string;
          isVideo: boolean;
        })[],
        fileInput: null as HTMLInputElement | null,
        postContent: "",
      },
    ]);
    type DraftImage = typeof posts[number]["images"][number];
    type DraftPost = { postContent: string; images: DraftImage[] };
    const platformDrafts = reactive<Partial<Record<TPlatform, DraftPost[]>>>({});
    const postingResults = ref<
      Array<{
        platform: TPlatform;
        state: "pending" | "success" | "failed";
        message?: string;
      }>
    >([]);
    const hasPartialResults = computed(
      () =>
        postingResults.value.some((result) => result.state === "success") &&
        postingResults.value.some((result) => result.state === "failed")
    );
    const platformName = (platform: TPlatform) =>
      ({
        x: "X",
        threads: "Threads",
        bsky: "Bluesky",
        mastodon: "Mastodon",
        farcaster: "Farcaster",
        lens: "Lens",
      }[platform]);

    const postContentCharCount = reactive(posts.map((p) => p.postContent.length));

    const maxCharCount = ref(getMaxCharCount(postPlatforms.value));
    const addToThread = () => {
      if (posts.length > 30) {
        stackAlertWarning("This thread is too long, please limit it to 30 posts");
        return;
      }
      posts.push({
        images: [],
        fileInput: null,
        postContent: "",
      });
      for (const draft of Object.values(platformDrafts))
        draft?.push({ postContent: "", images: [] });
      postContentCharCount.push(0);
    };

    const substractFromThread = () => {
      if (posts.length > 1) {
        posts.pop()?.images.forEach((image) => URL.revokeObjectURL(image.img));
        for (const draft of Object.values(platformDrafts))
          draft?.pop()?.images.forEach((image) => URL.revokeObjectURL(image.img));
        postContentCharCount.pop();
      }
    };

    watch(
      () => postPlatforms.value,
      (newVal) => {
        maxCharCount.value = getMaxCharCount(newVal);
      }
    );

    const resetModalState = () => {
      localReplyTo.value = null;
      posts.forEach((p) => {
        p.images.forEach((image) => URL.revokeObjectURL(image.img));
        p.images = [];
        p.postContent = "";
      });
      posts.splice(1);
      postContentCharCount.splice(0, postContentCharCount.length, 0);
      for (const platform of PLATFORMS) {
        platformDrafts[platform]?.forEach((post) =>
          post.images.forEach((image) => URL.revokeObjectURL(image.img))
        );
        delete platformDrafts[platform];
      }
      postingResults.value = [];
      postError.value = "";
      store.openPostModalReply = null;
      store.openPostShareLink = "";
      store.openPostPlatforms = PLATFORMS;
      openPostModal.value = false;
    };

    watch(
      () => store.openPostModal,
      (newVal) => {
        if (props.crossPostShare) {
          return;
        }

        if (newVal) {
          localReplyTo.value = store.openPostModalReply;
          intialPlatforms.value = store.openPostPlatforms ?? PLATFORMS;
          userPlatforms.value = LOCAL_POSTING_PLATFORMS.filter(
            (p) => store.userData?.connected?.[p]
          );
          postPlatforms.value = (intialPlatforms.value ?? PLATFORMS).filter((p) =>
            userPlatforms.value.includes(p)
          );
          if (store.openPostShareLink) {
            const location = document.getElementById("app");

            const observer = new MutationObserver(() => {
              const el = document.getElementById("post0");
              if (el) {
                observer.disconnect();
                posts[0].postContent = ` ${store.openPostShareLink}`;
                postContentCharCount[0] = posts[0].postContent.length;
                const s = window.getSelection();
                if (el && s) {
                  // insert a space before the link
                  el.appendChild(document.createTextNode("‎ "));

                  el.appendChild(document.createTextNode(`${store.openPostShareLink}`));
                  setTimeout(() => {
                    const r = document.createRange();
                    r.setStart(el, 0);
                    r.setEnd(el, 0);
                    s.removeAllRanges();
                    s.addRange(r);
                  }, 100);

                  // r.selectNodeContents(el);
                  // r.collapse(false); // <-- Set the cursor at the end of the selection
                  // s?.removeAllRanges();
                  // s?.addRange(r);
                  // el.focus();
                }
              }
            });

            if (location) {
              observer.observe(location, {
                childList: true,
                subtree: true,
                attributes: true,
                characterData: true,
              });
            }
          }

          openPostModal.value = newVal;
        } else {
          resetModalState();
        }
      }
    );

    const triggerFileInput = (index: number) => {
      if (posts?.[index]?.fileInput) {
        posts?.[index]?.fileInput?.click();
      }
    };

    const onFileUpload = async (f: File | Event, index: number) => {
      const imageFile = (posts?.[index]?.fileInput?.files?.[0] ?? f) as File;
      if (!imageFile) return;
      isFileUploading.value = true;
      try {
        if (imageFile.size > 100 * 1024 * 1024)
          throw new Error("Media must be 100 MB or smaller.");
        const upload = await mediaUpload(store, postPlatforms.value, imageFile);
        posts[index].images.push({
          ...upload,
          img: URL.createObjectURL(imageFile),
          id: Math.random().toString(36).substring(7),
          isVideo: imageFile.type.startsWith("video/"),
        });
        if (posts[index]?.fileInput?.value) {
          posts[index].fileInput.value = "";
        }
      } catch (error) {
        showError(error instanceof Error ? error.message : "Unable to add image.");
      } finally {
        isFileUploading.value = false;
      }
    };

    const showError = (msg: string, warn?: boolean) => {
      postErrorType.value = warn ? "warning" : "error";
      postError.value = msg;
      postErrorKey.value += 1;
    };

    const togglePlatformDraft = (platform: TPlatform, event: Event) => {
      if (!(event.target as HTMLInputElement).checked) {
        platformDrafts[platform]?.forEach((post) =>
          post.images.forEach((image) => URL.revokeObjectURL(image.img))
        );
        delete platformDrafts[platform];
        return;
      }
      const created: string[] = [];
      try {
        platformDrafts[platform] = posts.map((post) => ({
          postContent: post.postContent,
          images: post.images.map((image) => {
            const file = image[platform];
            if (!(file instanceof File))
              throw new Error("Could not copy the selected media.");
            const img = URL.createObjectURL(file);
            created.push(img);
            return { ...image, img };
          }),
        }));
      } catch (error) {
        created.forEach((url) => URL.revokeObjectURL(url));
        (event.target as HTMLInputElement).checked = false;
        showError(
          error instanceof Error ? error.message : "Could not customize the post."
        );
      }
    };

    const deleteDraftImage = (platform: TPlatform, index: number, id: string) => {
      const draft = platformDrafts[platform]?.[index];
      const image = draft?.images.find((item) => item.id === id);
      if (image) URL.revokeObjectURL(image.img);
      if (draft) draft.images = draft.images.filter((item) => item.id !== id);
    };

    const addDraftFile = async (platform: TPlatform, index: number, event: Event) => {
      const input = event.target as HTMLInputElement;
      const file = input.files?.[0];
      const draft = platformDrafts[platform]?.[index];
      if (!file || !draft) return;
      isFileUploading.value = true;
      try {
        if (file.size > 100 * 1024 * 1024)
          throw new Error("Media must be 100 MB or smaller.");
        const upload = await mediaUpload(store, [platform], file);
        draft.images.push({
          ...upload,
          img: URL.createObjectURL(file),
          id: Math.random().toString(36).substring(7),
          isVideo: file.type.startsWith("video/"),
        });
        input.value = "";
      } catch (error) {
        showError(error instanceof Error ? error.message : "Unable to add image.");
      } finally {
        isFileUploading.value = false;
      }
    };

    const sendClose = () => {
      resetModalState();
      store.openPostModal = false;
      openPostModal.value = false;
    };

    const deleteImage = (id: string, index: number) => {
      const image = posts[index].images.find((item) => item.id === id);
      if (image) URL.revokeObjectURL(image.img);
      posts[index].images = posts?.[index]?.images.filter((image) => image.id !== id);
    };

    const doSendPost = async () => {
      if (isSendPost.value || isFileUploading.value) return;
      const targets = hasPartialResults.value
        ? postPlatforms.value.filter((platform) =>
            postingResults.value.some(
              (result) => result.platform === platform && result.state === "failed"
            )
          )
        : [...postPlatforms.value];
      if (!targets.length) {
        showError("Select at least one platform to post.");
        return;
      }
      for (const platform of targets) {
        const limit = getMaxCharCount([platform]);
        const invalid = (platformDrafts[platform] ?? posts).some(
          (post) => !post.postContent.trim() || post.postContent.length > limit
        );
        if (invalid) {
          showError(
            `${platformName(
              platform
            )} posts must contain between 1 and ${limit} characters.`
          );
          return;
        }
      }
      const previous = hasPartialResults.value;
      postingResults.value = previous
        ? postingResults.value.map((result) =>
            targets.includes(result.platform)
              ? { platform: result.platform, state: "pending" }
              : result
          )
        : targets.map((platform) => ({ platform, state: "pending" }));
      isSendPost.value = true;
      try {
        await Promise.all(
          targets.map(async (platform) => {
            let message = "";
            const draft = platformDrafts[platform] ?? posts;
            const replyTo: IReplyTo | undefined = localReplyTo.value ?? undefined;
            try {
              const busy = ref(false);
              const result =
                draft.length > 1
                  ? await sendThread({
                      store,
                      isSendPost: busy,
                      replyTo,
                      posts: draft.map((post) => ({
                        postContent: post.postContent,
                        media: post.images,
                        maxCharCount: getMaxCharCount([platform]),
                        postPlatforms: [platform],
                      })),
                      showError: (error) => {
                        message = error;
                      },
                      stackAlertWarning: (warning) => {
                        message = warning;
                      },
                    })
                  : await sendPost({
                      store,
                      isSendPost: busy,
                      replyTo,
                      postContent: draft[0]!.postContent,
                      media: draft[0]!.images,
                      maxCharCount: getMaxCharCount([platform]),
                      postPlatforms: [platform],
                      showError: (error) => {
                        message = error;
                      },
                      stackAlertWarning: (warning) => {
                        message = warning;
                      },
                    });
              const ok = !!result && !(draft.length > 1 && message);
              const position = postingResults.value.findIndex(
                (entry) => entry.platform === platform
              );
              postingResults.value[position] = {
                platform,
                state: ok ? "success" : "failed",
                message: message || (ok ? undefined : "Posting failed."),
              };
              if (ok)
                stackAlertSuccess(
                  `Post succeeded on ${platformName(platform)}.${
                    message ? ` ${message}` : ""
                  }`
                );
              else
                stackAlertWarning(
                  `Post failed on ${platformName(platform)}: ${
                    message || "Posting failed."
                  }`
                );
            } catch (error) {
              message = error instanceof Error ? error.message : "Posting failed.";
              const position = postingResults.value.findIndex(
                (entry) => entry.platform === platform
              );
              postingResults.value[position] = {
                platform,
                state: "failed",
                message: `Could not confirm the result. Check the platform before retrying. ${message}`,
              };
              stackAlertWarning(`Post failed on ${platformName(platform)}: ${message}`);
            }
          })
        );
      } finally {
        isSendPost.value = false;
      }
      if (postingResults.value.every((result) => result.state === "success")) {
        ctx.emit("success");
        sendClose();
        if (store.openPostShareLink) {
          stackAlertSuccess("Post sent, you'll be redirected back after 3 seconds");
          await wait(3000);
        }
      }
    };

    const updatePostPlatforms = (event: any) => {
      const platform = event.detail.value;
      const checked = event.detail.checked;
      if (checked) {
        postPlatforms.value = [...postPlatforms.value, platform];
      } else {
        postPlatforms.value = postPlatforms.value.filter((p) => p !== platform);
      }
      if (mobilePreferences.rememberPlatforms.value) {
        mobilePreferences.saveSelection(postPlatforms.value);
        if (mobilePreferences.preferenceError.value)
          showError(mobilePreferences.preferenceError.value);
      }
    };

    return {
      openPostModal,
      isSendPost,
      postContentCharCount,
      postError,
      postErrorKey,
      postErrorType,
      doSendPost,
      sendClose,
      postPlatforms,
      onFileUpload,
      triggerFileInput,
      isFileUploading,
      deleteImage,
      maxCharCount,
      updatePostPlatforms,
      userPlatforms,
      posts,
      addToThread,
      substractFromThread,
      localReplyTo,
      intialPlatforms,
      platformDrafts,
      postingResults,
      hasPartialResults,
      platformName,
      getMaxCharCount,
      togglePlatformDraft,
      deleteDraftImage,
      addDraftFile,
    };
  },
});
</script>

<style lang="scss">
.cross-post ion-checkbox {
  --border-color-checked: var(--ion-color-primary);
  --checkbox-background-checked: var(--ion-color-primary);
  --checkmark-color: var(--ion-color-primary-contrast);
}
.platform-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
}
.platform-grid ion-checkbox {
  width: 100%;
}

.composer-card {
  background: var(--ion-card-background, var(--ion-color-step-50));
  color: var(--ion-text-color);
}
.composer-help {
  color: var(--ion-color-step-700);
}
.composer-help summary {
  cursor: pointer;
  margin-bottom: 0.4rem;
}
.cross-post .text-gray-500 {
  color: var(--ion-color-step-700);
}
.cross-post button.bg-stone-600,
.cross-post button.bg-rose-700 {
  color: #fff;
}
[contenteditable="true"]:empty:before {
  content: attr(placeholder);
  pointer-events: none;
  display: block; /* For Firefox */
}

.txt-box {
  background-color: var(--ion-background-color);
  border: 1px solid var(--ion-color-step-400);
  border-radius: 0.5rem;
  min-height: 8rem;
  color: var(--ion-text-color);
  overflow-y: auto;
  word-wrap: break-word;
  overflow-wrap: break-word;
  overflow-x: hidden;
  white-space: pre-wrap;
}
</style>
