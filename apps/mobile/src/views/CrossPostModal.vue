<template>
  <div>
    <ion-modal :is-open="openPostModal" @didDismiss="sendClose">
      <ion-header>
        <ion-toolbar>
          <ion-title>{{ localReplyTo ? "Reply" : "Create post" }}</ion-title>
          <ion-buttons slot="end">
            <ion-button @click="sendClose">Cancel</ion-button>
            <button
              :disabled="isSendPost"
              class="bg-stone-600 border-0 py-2 px-6 focus:outline-none hover:bg-stone-700 rounded text-[0.8rem]"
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
            <div
              class="glassCard rounded-lg p-4 flex flex-col md:ml-auto w-full mt-4 relative shadow-md"
            >
              <div>
                <div v-if="userPlatforms.length > 1" class="block my-4">
                  <ion-checkbox
                    v-for="platfrom of userPlatforms"
                    :key="platfrom"
                    class="p-2"
                    :value="platfrom"
                    :checked="postPlatforms.includes(platfrom)"
                    mode="ios"
                    label-placement="start"
                    @ion-change="updatePostPlatforms"
                  >
                    <span class="ml-2">{{ platfrom === "x" ? "X" : platfrom }}</span>
                  </ion-checkbox>
                </div>
                <p class="mb-3 text-xs text-gray-500">
                  Posts are sent from this device. X posts use the selected Buffer channel.
                  Threads API media requires temporary storage. Threads accepts JPEG/PNG
                  up to 8 MB and MP4/MOV up to 100 MB, and can take several minutes.
                  Farcaster accepts up to two images or videos.
                  Bluesky and Lens accept images only.
                </p>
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
                <div v-for="(post, index) in posts" :key="index">
                  <label
                    :for="`post${index}`"
                    class="leading-7 text-sm text-gray-600 dark:text-gray-300"
                    >Content</label
                  >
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
                      <video v-if="image.isVideo" :src="image.img" class="max-w-20 max-h-20 mx-2" controls />
                      <img v-else :src="image.img" alt="" class="max-w-20 max-h-20 mx-2" />
                      <button
                        class="bg-rose-700 border-0 p-1 mx-auto my-2 focus:outline-none hover:bg-rose-900 rounded text-[0.8rem]"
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
                <div class="flex justify-between mb-2">
                  <button
                    v-if="!localReplyTo"
                    :disabled="isSendPost"
                    class="w-1/2 mr-1 bg-stone-600 border-0 py-2 px-6 focus:outline-none hover:bg-stone-700 rounded text-[0.8rem]"
                    @click="addToThread"
                  >
                    <BtnSpinner v-if="isSendPost" class="inline w-4" /><AddIcon
                      class="w-4 inline"
                    />
                    {{ posts.length > 1 ? "Add new post to Thread" : "Create Thread" }}
                  </button>
                  <button
                    v-if="posts.length > 1"
                    :disabled="isSendPost"
                    class="w-1/2 ml-1 bg-stone-600 border-0 py-2 px-6 focus:outline-none hover:bg-stone-700 rounded text-[0.8rem]"
                    @click="substractFromThread"
                  >
                    <BtnSpinner v-if="isSendPost" class="inline w-4" /><SubstractIcon
                      class="w-4 inline mr-2"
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
import { defineComponent, ref, reactive, watch } from "vue";

import BtnSpinner from "icons/src/btnSpinner.vue";
import Alert from "components/functional/alert.vue";
import { useMainStore } from "@/store/main";
import { stackAlertSuccess, stackAlertWarning } from "@/store/alert-store";
import type {
  TPlatform,
  IReplyTo,
} from "shared/src/types/web3-posting";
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
      postContentCharCount.push(0);
    };

    const substractFromThread = () => {
      if (posts.length > 1) {
        posts.pop()?.images.forEach((image) => URL.revokeObjectURL(image.img));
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
      store.openPostModalReply = null;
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
        if (imageFile.size > 100 * 1024 * 1024) throw new Error("Media must be 100 MB or smaller.");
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
      let replyTo: IReplyTo | undefined = undefined;
      if (localReplyTo.value) {
        replyTo = localReplyTo.value;
      }
      let result;
      if (posts.length > 1) {
        result = await sendThread({
          store,
          posts: posts.map((p) => {
            return {
              postContent: p.postContent,
              media: p.images ?? [],
              maxCharCount: maxCharCount.value,
              postPlatforms: postPlatforms.value,
            };
          }),
          isSendPost,
          replyTo,
          showError,
          stackAlertSuccess,
          stackAlertWarning,
        });
      } else {
        const media = posts?.[0]?.images ?? [];

        result = await sendPost({
          store,
          postContent: posts?.[0]?.postContent,
          postPlatforms: postPlatforms.value,
          maxCharCount: maxCharCount.value,
          isSendPost,
          replyTo,
          media,
          showError,
          stackAlertSuccess,
          stackAlertWarning,
        });
      }
      if (result) {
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
    };
  },
});
</script>

<style lang="scss">
.cross-post ion-checkbox {
  --border-color-checked: #739d62;
  --checkbox-background-checked: #405c252b;
}

[contenteditable="true"]:empty:before {
  content: attr(placeholder);
  pointer-events: none;
  display: block; /* For Firefox */
}

.txt-box {
  background-color: #a1a5a952;
  border: 4px solid #3333339e;
  border-radius: 0.7rem;
  min-height: 13rem;
  color: aliceblue;
  overflow-y: scroll;
  word-wrap: break-word;
  overflow-wrap: break-word;
  overflow-x: hidden;
  white-space: pre-wrap;
}
</style>
