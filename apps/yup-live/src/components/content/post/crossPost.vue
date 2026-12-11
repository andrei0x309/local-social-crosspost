<template>
  <o-modal v-model:active="openPostModal" contentClass="modalDefault" @close="sendClose">
    <section class="body-font relative">
      <div class="container p-1 mx-auto flex">
        <div
          class="glassCard rounded-lg p-8 flex flex-col md:ml-auto w-full relative mt-0 shadow-md"
        >
          <div>
            <o-button
              style="
                width: 2rem;
                position: absolute;
                right: 1rem;
                top: 1rem;
                padding-right: 0.5rem;
              "
              class="bg-stone-800 hover:bg-stone-700 rounded text-lg"
              icon-left="times"
              label="X"
              @click="sendClose"
            />
          </div>

          <h2 class="text-lg mb-1 font-medium title-font">
            {{ intialPlatforms?.length > 1 ? "Create New Post" : "Reply" }}
          </h2>
          <div v-if="intialPlatforms?.length > 1" class="block my-4">
            <o-checkbox
              v-for="platfrom of userPlatforms"
              :key="platfrom"
              v-model="postPlatforms"
              class="p-2"
              :native-value="platfrom"
            >
              <span class="ml-2">{{ platfrom }}</span>
            </o-checkbox>
          </div>
          <p class="mb-3 text-xs text-stone-400">
            Posts are sent directly from this device. Other provider adapters are not
            available for local posting yet.
          </p>
          <div class="relative mb-4">
            <Alert
              :key="postErrorKey"
              :hidden="!postError.length"
              :message="postError"
              :timeout="36000"
              title="Error"
              :type="postErrorType"
            />
          </div>
          <div v-for="(post, index) in posts" :key="index">
            <label
              :for="`post${index}`"
              class="leading-7 text-sm dark:text-gray-300 text-stone-100"
              >Content</label
            >
            <pre
              :id="`post${index}`"
              editable
              :contenteditable="!isSendPost"
              placeholder="Write here..."
              class="txt-box w-full bg-stone-700 text-gray-200 rounded border border-gray-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 h-36 text-base outline-none py-1 px-3 resize-none leading-6 transition-colors duration-200 ease-in-out"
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
            <div class="flex flex-col">
              <div v-if="post.images.length" class="flex">
                <div
                  v-for="image of post.images"
                  :key="image.id"
                  class="flex flex-col items-center"
                >
                  <img :src="image.img" class="max-w-20 max-h-20 mx-2" />
                  <button
                    class="bg-rose-700 border-0 p-1 mx-auto my-2 focus:outline-none hover:bg-rose-900 rounded text-lg"
                    @click="() => !isSendPost && deleteImage(image.id, index)"
                  >
                    <DeleteIcon class="inline w-6" />
                  </button>
                </div>
              </div>
              <input
                :ref="el => {
                if(el && posts[index]) {
                  posts[index].fileInput = el as HTMLInputElement;
                }
              }"
                type="file"
                style="display: none"
                accept="image/*"
                @change="(f) => onFileUpload(f, index)"
              />
              <div>
                <button
                  class="w-full bg-stone-600 mb-4 border-0 py-2 px-6 focus:outline-none hover:bg-stone-700 rounded text-lg text-[0.8rem]"
                  :disabled="isFileUploading || isSendPost"
                  @click="triggerFileInput(index)"
                >
                  <BtnSpinner
                    v-if="isFileUploading"
                    class="inline mr-2 w-4"
                  /><ImageUploadIcon class="inline mr-2 w-4" />
                  Add Image
                </button>
              </div>
            </div>
          </div>
          <div>
            <div class="flex justify-center mb-4">
              <button
                v-if="intialPlatforms?.length > 1"
                :disabled="isSendPost"
                class="w-1/2 mr-1 bg-stone-600 border-0 py-2 px-6 focus:outline-none hover:bg-stone-700 rounded text-lg"
                @click="addToThread"
              >
                <BtnSpinner v-if="isSendPost" class="inline mr-2" /><AddIcon
                  class="w-6 inline mr-2"
                />
                {{ posts.length > 1 ? "Add new post to Thread" : "Create Thread" }}
              </button>
              <button
                v-if="posts.length > 1"
                :disabled="isSendPost"
                class="w-1/2 mr-1 bg-stone-600 border-0 py-2 px-6 focus:outline-none hover:bg-stone-700 rounded text-lg"
                @click="substractFromThread"
              >
                <BtnSpinner v-if="isSendPost" class="inline mr-2" /><SubstractIcon
                  class="w-6 inline mr-2"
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
              class="w-full bg-stone-600 border-0 py-2 px-6 focus:outline-none hover:bg-stone-700 rounded text-lg"
              @click="doSendPost"
            >
              <BtnSpinner v-if="isSendPost" class="inline mr-2" /><SendIcon
                class="w-5 inline mr-2"
              />Send
            </button>
          </div>
        </div>
      </div>
    </section>
  </o-modal>
</template>

<script lang="ts">
import { defineComponent, onMounted, ref, watch, onUnmounted, reactive } from "vue";
import BtnSpinner from "icons/src/btnSpinner.vue";
import Alert from "components/functional/alert.vue";
import { useMainStore } from "@/store/main";
import { stackAlertSuccess, stackAlertWarning } from "@/store/alertStore";
import type {
  TPlatform,
  IReplyTo,
} from "shared/src/types/web3-posting";
import ImageUploadIcon from "icons/src/imageUpload.vue";
import SendIcon from "icons/src/send.vue";
import {
  mediaUpload,
  sendPost,
  PLATFORMS,
  sendThread,
} from "shared/src/utils/requests/web3-posting";
import { LOCAL_POSTING_PLATFORMS } from "shared/src/utils/requests/bsky";
import DeleteIcon from "icons/src/delete.vue";
import { getMaxCharCount } from "shared/src/utils/requests/crossPost";
import AddIcon from "icons/src/add.vue";
import SubstractIcon from "icons/src/substract.vue";

export default defineComponent({
  name: "CrossPost",
  components: {
    BtnSpinner,
    Alert,
    SendIcon,
    ImageUploadIcon,
    DeleteIcon,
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
  },
  emits: ["success", "update:openModal"],
  setup(props, ctx) {
    const openPostModal = ref(props.openModal);
    const postError = ref("");
    const postErrorKey = ref(0);
    const isSendPost = ref(false);
    const store = useMainStore();
    const intialPlatforms = ref(store.openPostPlatforms ?? PLATFORMS);
    const userPlatforms = ref(
      LOCAL_POSTING_PLATFORMS.filter((p) => store.userData?.connected?.[p])
    );
    const postPlatforms = ref(
      (intialPlatforms.value ?? PLATFORMS)

        .filter((p) => userPlatforms.value.includes(p))
        .filter((p) => p !== "threads") as TPlatform[]
    );
    const isFileUploading = ref(false);
    const maxCharCount = ref(getMaxCharCount(postPlatforms.value));
    const postErrorType = ref("error");
    const localReplyTo = ref(store.openPostModalReply);

    const posts = reactive([
      {
        images: [] as {
          twiter: string;
          farcaster: string;
          lens: string;
          bsky: string;
          threads: string;
          mastodon: string;
          img: string;
          id: string;
        }[],
        fileInput: null as HTMLInputElement | null,
        postContent: "",
      },
    ]);

    const postContentCharCount = reactive(posts.map((p) => p.postContent.length));

    // eslint-disable-next-line no-unused-vars, @typescript-eslint/no-unused-vars
    let pasteListner = async (_e: ClipboardEvent) => {
      // ignore
    };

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
        posts.pop();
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
      posts.forEach((p) => {
        p.images = [];
        p.postContent = "";
      });
      localReplyTo.value = null;
      store.openPostModalReply = null;
      store.openPostPlatforms = PLATFORMS;
      openPostModal.value = false;
    };

    watch(
      () => store.openPostModal,
      (newVal) => {
        if (newVal) {
          localReplyTo.value = store.openPostModalReply;
          intialPlatforms.value = store.openPostPlatforms ?? PLATFORMS;
          userPlatforms.value = LOCAL_POSTING_PLATFORMS.filter(
            (p) => store.userData?.connected?.[p]
          );
          postPlatforms.value = (intialPlatforms.value ?? PLATFORMS).filter((p) =>
            userPlatforms.value.includes(p)
          );
          openPostModal.value = newVal;
        } else {
          resetModalState();
        }
      }
    );

    const fileToBase64 = (file: File) => {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => resolve(reader.result);
        reader.onerror = (error) => reject(error);
      });
    };

    const onFileUpload = async (f: File | Event, index: number) => {
      const isFile = f instanceof File;
      const imageFile = (isFile ? f : posts?.[index]?.fileInput?.files?.[0]) as File;
      if (!imageFile || isFileUploading.value) return;
      isFileUploading.value = true;
      const imageBase64 = await fileToBase64(imageFile);
      const upload = (await mediaUpload(store, postPlatforms.value, imageFile)) as any;

      if (upload?.errors) {
        const platforms = [] as TPlatform[];
        for (const error of upload.errors) {
          platforms.push(error.platform);
        }
        postPlatforms.value = postPlatforms.value.filter((p) => !platforms.includes(p));
        showError(
          `Error uploading image to ${platforms.join(", ")}, platforms removed from post`,
          true
        );
        if (Object.keys(upload.results).length) {
          posts[index].images.push(upload.results);
        }
      } else {
        posts[index].images.push(upload);
      }

      upload.img = imageBase64 as string;
      upload.id = Math.random().toString(36).substring(7);
      posts[index].fileInput?.value && (posts[index].fileInput.value = "");
      isFileUploading.value = false;
    };

    const triggerFileInput = (index: number) => {
      if (posts?.[index]?.fileInput) {
        posts?.[index]?.fileInput?.click();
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
      }
    };

    onMounted(() => {
      pasteListner = async (e) => {
        for (const clipboardItem of (e?.clipboardData?.files ?? []) as File[]) {
          if (clipboardItem.type.startsWith("image/")) {
            e.preventDefault();
            onFileUpload(clipboardItem, posts.length - 1);
          }
        }
      };
      document.addEventListener("paste", pasteListner);
      for (let i = 0; i < posts.length; i++) {
        const postEl = document.getElementById(`post${i}`);
        if (postEl) {
          postEl.innerHTML = posts[i].postContent;
        }
      }
    });

    onUnmounted(() => {
      document.removeEventListener("paste", pasteListner);
    });

    return {
      openPostModal,
      isSendPost,
      postContentCharCount,
      postError,
      postErrorKey,
      doSendPost,
      sendClose,
      postPlatforms,
      onFileUpload,
      triggerFileInput,
      isFileUploading,
      deleteImage,
      maxCharCount,
      userPlatforms,
      posts,
      addToThread,
      substractFromThread,
      postErrorType,
      intialPlatforms,
    };
  },
});
</script>

<style lang="scss">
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
  text-align: left;
  -webkit-user-modify: read-write-plaintext-only;
  user-modify: read-write-plaintext-only;
}

[contenteditable="true"]:empty:before {
  content: attr(placeholder);
  pointer-events: none;
  display: block; /* For Firefox */
}

</style>
