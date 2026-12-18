<script setup lang="ts">
import type { ConnectionSummary } from "../types/connections";
type AuthUser = {
  id: string;
  username: string;
  role: string;
};

type UserSummary = AuthUser & {
  createdAt: string;
};

const { data: authState, refresh: refreshAuth } = await useFetch<{
  registrationOpen: boolean;
  user: AuthUser | null;
}>("/api/auth/state");
const {
  data: connections,
  status: connectionsStatus,
  refresh: refreshConnections,
} = await useFetch<ConnectionSummary[]>("/api/connections", {
  immediate: false,
  watch: false,
});

const authMode = ref<"login" | "register">("login");
const authForm = reactive({ username: "", password: "" });
const authError = ref("");
const authBusy = ref(false);
const activeTab = ref<"connections" | "compose" | "settings" | "api">("connections");
const adminForm = reactive({ username: "", password: "", role: "user" as "user" | "demo" });
const adminError = ref("");
const adminBusy = ref(false);
const selectedPlatforms = ref<string[]>([]);
const retainPlatforms = ref(false);
const preferenceBusy = ref(false);
const preferenceReady = ref(false);
const preferenceError = ref("");
const apiPrefix = ref("");
const apiPrefixReady = ref(false);
const apiPrefixBusy = ref(false);
const apiPrefixError = ref("");
const { data: users, refresh: refreshUsers } = await useFetch<UserSummary[]>(
  "/api/admin/users",
  {
    immediate: false,
    watch: false,
  }
);

watchEffect(() => {
  if (authState.value?.registrationOpen) authMode.value = "register";
});

const isConnected = (platform: string) =>
  connections.value?.some((connection) => connection.platform === platform) ?? false;

const loadPreference = async () => {
  const userId = authState.value?.user?.id;
  if (!userId) return;
  preferenceReady.value = false;
  preferenceError.value = "";
  try {
    const preference = await $fetch<{ retainPlatforms: boolean; platforms: string[] }>("/api/settings");
    if (authState.value?.user?.id !== userId) return;
    retainPlatforms.value = preference.retainPlatforms;
    selectedPlatforms.value = preference.retainPlatforms
      ? preference.platforms.filter((platform) => !connections.value || isConnected(platform))
      : [];
    preferenceReady.value = true;
  } catch (error) {
    preferenceError.value = error instanceof Error ? error.message : "Could not load posting preferences.";
  }
};

const savePreference = async (retain = retainPlatforms.value) => {
  preferenceBusy.value = true;
  preferenceError.value = "";
  try {
    await $fetch("/api/settings", {
      method: "POST",
      body: { retainPlatforms: retain, platforms: selectedPlatforms.value },
    });
    retainPlatforms.value = retain;
  } catch (error) {
    preferenceError.value = error instanceof Error ? error.message : "Could not save posting preferences.";
  } finally {
    preferenceBusy.value = false;
  }
};

const loadApiPrefix = async () => {
  const userId = authState.value?.user?.id;
  if (!userId) return;
  apiPrefixReady.value = false;
  apiPrefixError.value = "";
  try {
    const result = await $fetch<{ prefix: string }>("/api/api-prefix");
    if (authState.value?.user?.id !== userId) return;
    apiPrefix.value = result.prefix;
    apiPrefixReady.value = true;
  } catch (error) {
    apiPrefixError.value = error instanceof Error ? error.message : "Could not load API prefix.";
  }
};

const saveApiPrefix = async (prefix: string) => {
  apiPrefixBusy.value = true;
  apiPrefixError.value = "";
  try {
    const result = await $fetch<{ prefix: string }>("/api/admin/api-prefix", { method: "POST", body: { prefix } });
    apiPrefix.value = result.prefix;
  } catch (error) {
    apiPrefixError.value = error instanceof Error ? error.message : "Could not save API prefix.";
  } finally {
    apiPrefixBusy.value = false;
  }
};

watch(
  () => authState.value?.user?.id,
  (userId) => {
    if (userId) {
      void refreshConnections();
      void loadPreference();
      void loadApiPrefix();
    } else {
      connections.value = undefined;
      selectedPlatforms.value = [];
      retainPlatforms.value = false;
      preferenceReady.value = false;
      apiPrefixReady.value = false;
      apiPrefix.value = "";
    }
  }
);
onMounted(() => {
  if (authState.value?.user) {
    void refreshConnections();
    void loadPreference();
    void loadApiPrefix();
  }
});

watch(connections, (value) => {
  if (value) selectedPlatforms.value = selectedPlatforms.value.filter((platform) =>
    value.some((connection) => connection.platform === platform)
  );
});

const submitAuth = async () => {
  authBusy.value = true;
  authError.value = "";
  try {
    await $fetch(`/api/auth/${authMode.value}`, {
      method: "POST",
      body: authForm,
    });
    authForm.password = "";
    await refreshAuth();
  } catch (error) {
    authError.value = error instanceof Error ? error.message : "Unable to sign in.";
  } finally {
    authBusy.value = false;
  }
};

const signOut = async () => {
  await $fetch("/api/auth/logout", { method: "POST" });
  await refreshAuth();
  activeTab.value = "connections";
};

const createUser = async () => {
  adminBusy.value = true;
  adminError.value = "";
  try {
    await $fetch("/api/admin/users", { method: "POST", body: adminForm });
    adminForm.username = "";
    adminForm.password = "";
    await refreshUsers();
  } catch (error) {
    adminError.value =
      error instanceof Error ? error.message : "Unable to create the account.";
  } finally {
    adminBusy.value = false;
  }
};

watch(
  () => authState.value?.user?.role,
  (role) => {
    if (role === "admin") refreshUsers();
  },
  { immediate: true }
);
</script>

<template>
  <main class="page-shell">
    <header class="mb-10 grid items-center gap-4 lg:grid-cols-[1fr_auto_1fr]">
      <span class="hidden lg:block" aria-hidden="true"></span>
      <NuxtLink to="/" class="flex items-center justify-center gap-3 no-underline">
        <img
          :src="'/logo.png'"
          alt=""
          class="size-12 shrink-0 rounded-2xl object-cover"
        />
        <span class="text-center sm:text-left">
          <strong class="block text-lg leading-tight text-slate-950"
            >LocalCrosspost</strong
          >
          <span class="block text-sm text-slate-500"
            >Your accounts. Your posts. Your server.</span
          >
        </span>
      </NuxtLink>
      <div class="flex items-center justify-center gap-3 lg:justify-end">
        <UColorModeSwitch label="Dark mode" color="neutral" size="sm" />
        <UButton
          v-if="authState?.user"
          color="neutral"
          variant="outline"
          icon="i-lucide-log-out"
          class="cursor-pointer whitespace-nowrap"
          @click="signOut"
        >
          Sign out
        </UButton>
      </div>
    </header>

    <section v-if="!authState?.user" class="surface mx-auto max-w-lg p-7 sm:p-9">
      <p class="mb-2 text-sm font-semibold uppercase tracking-wide text-indigo-600">
        {{ authMode === "register" ? "Initial setup" : "Welcome back" }}
      </p>
      <h1 class="text-2xl font-bold text-slate-950">
        {{
          authMode === "register"
            ? "Create the administrator account"
            : "Sign in to your workspace"
        }}
      </h1>
      <p class="muted mt-2 text-sm">
        {{
          authMode === "register"
            ? "Public registration closes permanently after this first account is created."
            : "Your connections and credentials stay on this server."
        }}
      </p>
      <form class="mt-7 space-y-4" @submit.prevent="submitAuth">
        <label class="block text-sm font-medium text-slate-700">
          Username
          <UInput
            v-model="authForm.username"
            class="mt-1.5 w-full"
            autocomplete="username"
            required
            minlength="3"
            maxlength="32"
          />
        </label>
        <label class="block text-sm font-medium text-slate-700">
          Password
          <UInput
            v-model="authForm.password"
            class="mt-1.5 w-full"
            type="password"
            :autocomplete="authMode === 'register' ? 'new-password' : 'current-password'"
            required
            minlength="12"
            maxlength="256"
          />
          <span class="muted mt-1 block text-xs">Use at least 12 characters.</span>
        </label>
        <p v-if="authError" role="alert" class="text-sm text-red-600">{{ authError }}</p>
        <UButton type="submit" block :loading="authBusy">
          {{ authMode === "register" ? "Create administrator" : "Sign in" }}
        </UButton>
      </form>
    </section>

    <template v-else>
      <section class="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="text-sm font-medium text-indigo-600">Private workspace</p>
          <h1 class="mt-1 text-3xl font-bold tracking-tight text-slate-950">
            Good to see you, {{ authState.user.username }}
          </h1>
          <p class="muted mt-2">
            Manage your social connections and publish from one place.
          </p>
        </div>
        <div
          class="workspace-tabs flex rounded-xl bg-slate-200/70 p-1"
          role="tablist"
          aria-label="Workspace sections"
        >
          <button
            class="cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold transition hover:brightness-90 dark:hover:brightness-125"
            :class="
              activeTab === 'connections'
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-600'
            "
            role="tab"
            :aria-selected="activeTab === 'connections'"
            @click="activeTab = 'connections'"
          >
            Connections
          </button>
          <button
            class="cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold transition hover:brightness-90 dark:hover:brightness-125"
            :class="
              activeTab === 'compose'
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-600'
            "
            role="tab"
            :aria-selected="activeTab === 'compose'"
            @click="activeTab = 'compose'"
          >
            Create post
          </button>
          <button
            v-for="tab in [{ id: 'settings', label: 'Settings' }, { id: 'api', label: 'API' }] as const"
            :key="tab.id"
            class="cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold transition hover:brightness-90 dark:hover:brightness-125"
            :class="activeTab === tab.id ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'"
            role="tab"
            :aria-selected="activeTab === tab.id"
            @click="activeTab = tab.id"
          >
            {{ tab.label }}
          </button>
        </div>
      </section>

      <p v-if="authState.user.role === 'demo'" role="status" class="surface mb-6 p-4 text-sm">
        This is a read-only demo account. You can view the interface, but cannot change connections or publish posts.
      </p>

      <SettingsPanel v-if="activeTab === 'settings'" :retain-platforms="retainPlatforms"
        :busy="preferenceBusy || !preferenceReady" :demo="authState.user.role === 'demo'"
        :error="preferenceError" :admin="authState.user.role === 'admin'" :api-prefix="apiPrefix"
        :prefix-busy="apiPrefixBusy || !apiPrefixReady" :prefix-error="apiPrefixError"
        @change="savePreference" @retry="loadPreference" @save-prefix="saveApiPrefix" @retry-prefix="loadApiPrefix" />
      <ApiPanel v-else-if="activeTab === 'api'" :demo="authState.user.role === 'demo'"
        :prefix="apiPrefix" :prefix-ready="apiPrefixReady" :prefix-error="apiPrefixError" @retry-prefix="loadApiPrefix" />
      <section
        v-else-if="!connections && connectionsStatus !== 'error'"
        class="surface p-6"
        role="status"
        aria-live="polite"
      >
        Loading your connections…
      </section>
      <section v-else-if="!connections" class="surface p-6" role="alert">
        <p>Could not load your connections. Please try again.</p>
        <UButton
          class="mt-4 cursor-pointer"
          color="neutral"
          variant="outline"
          @click="refreshConnections()"
          >Retry</UButton
        >
      </section>
      <ConnectionsPanel v-if="connections" v-show="activeTab === 'connections'" v-model="selectedPlatforms"
        :connections="connections" :refresh-connections="refreshConnections" :demo="authState.user.role === 'demo'"
        @selection-change="retainPlatforms && savePreference()" />

        <section v-if="authState.user.role === 'admin' && connections" v-show="activeTab === 'connections'" class="surface mt-6 p-6">
          <div class="mb-5">
            <h2 class="text-lg font-semibold text-slate-950">Manage users</h2>
            <p class="muted mt-1 text-sm">
              Create accounts for people who can access this instance.
            </p>
          </div>
          <form
            class="grid gap-3 md:grid-cols-[1fr_1fr_auto]"
            @submit.prevent="createUser"
          >
            <UInput
              v-model="adminForm.username"
              placeholder="Username"
              autocomplete="off"
              required
              minlength="3"
              maxlength="32"
            />
            <UInput
              v-model="adminForm.password"
              placeholder="Temporary password (12+ characters)"
              type="password"
              autocomplete="new-password"
              required
              minlength="12"
              maxlength="256"
            />
            <label class="text-sm">
              Account type
              <select v-model="adminForm.role" class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                <option value="user">Regular user</option>
                <option value="demo">Read-only demo</option>
              </select>
            </label>
            <UButton type="submit" :loading="adminBusy">Create user</UButton>
          </form>
          <p v-if="adminError" role="alert" class="mt-3 text-sm text-red-600">
            {{ adminError }}
          </p>
          <div v-if="users?.length" class="mt-6 divide-y divide-slate-100">
            <div
              v-for="user in users"
              :key="user.id"
              class="flex items-center justify-between py-3 text-sm"
            >
              <span class="font-medium text-slate-800">{{ user.username }}</span>
              <span class="text-slate-500">{{ user.role }}</span>
            </div>
          </div>
        </section>

      <ComposePanel v-show="activeTab === 'compose' && !!connections" v-model="selectedPlatforms"
        :connected-platforms="connections?.map((connection) => connection.platform) || []"
        :demo="authState.user.role === 'demo'" :preference-busy="preferenceBusy"
        :preference-ready="preferenceReady" :preference-error="preferenceError"
        @selection-change="retainPlatforms && savePreference()" @retry-preference="loadPreference" />
    </template>
  </main>
</template>
