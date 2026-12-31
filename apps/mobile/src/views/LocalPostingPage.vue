<template>
  <ion-page>
    <ion-header>
      <ion-toolbar>
        <ion-title
          ><span class="flex items-center gap-2"
            ><img
              src="/assets/icon/icon.png"
              alt=""
              class="h-9 w-9 rounded-lg"
            />LocalCrosspost</span
          ></ion-title
        >
        <ion-buttons slot="end">
          <ion-button aria-label="Settings" @click="activeTab = 'settings'">
            <ion-icon slot="icon-only" :icon="settingsOutline" />
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding page-content">
      <main class="mx-auto max-w-2xl pb-4">
        <section
          v-show="activeTab === 'crosspost'"
          id="crosspost-panel"
          role="tabpanel"
          aria-labelledby="crosspost-tab"
        >
          <h1 class="mb-2 text-2xl font-semibold">Cross-post from your device</h1>
          <p class="mb-4 text-sm text-stone-400">
            Posts are sent directly to your selected connected providers.
          </p>
          <ion-button
            expand="block"
            :disabled="!canCrossPost || !connectionsReady"
            @click="openComposer"
          >
            Create post
          </ion-button>
          <p
            v-if="connectionsReady && !canCrossPost"
            class="mt-3 text-center text-sm text-stone-400"
          >
            Connect a platform in the Connections tab to start posting.
          </p>
        </section>
        <section
          v-show="activeTab === 'connections'"
          id="connections-panel"
          role="tabpanel"
          aria-labelledby="connections-tab"
        >
          <h1 class="mb-2 text-2xl font-semibold">Connections</h1>
          <p class="mb-6 text-sm text-stone-400">
            Connect X, Threads, Bluesky, Mastodon, Farcaster, or Lens. Provider
            credentials stay on this device.
          </p>
          <div v-if="!connectionsReady">
            <p class="mb-3 text-sm text-stone-400">
              {{ connectionLoadError || "Loading connections…" }}
            </p>
            <ion-button v-if="connectionLoadError" @click="loadConnections"
              >Retry</ion-button
            >
          </div>
          <template v-else>
            <p v-if="orderError" role="alert" class="text-sm text-red-400">
              {{ orderError }}
            </p>
            <div ref="connectionList">
              <div v-for="platform in connectionOrder" :key="platform" class="relative">
                <ConnectionOrderHandle
                  :label="CONNECTION_LABELS[platform]"
                  @keydown="keyboardMove(platform, $event)"
                />
                <ion-card v-if="platform === 'mastodon'">
                  <ion-card-header>
                    <ion-card-title class="flex items-center gap-2"
                      ><MastodonIcon class="h-6 w-6" />Mastodon</ion-card-title
                    >
                    <ion-card-subtitle>{{
                      mastodonConnection
                        ? "Connected on this device"
                        : "Connect an instance and account"
                    }}</ion-card-subtitle>
                  </ion-card-header>
                  <ion-card-content>
                    <template v-if="mastodonConnection">
                      <p class="mb-3">Connected as @{{ mastodonConnection.username }}</p>
                      <p class="mb-3">
                        <a
                          :href="mastodonConnection.profileUrl"
                          @click.prevent="openProfile(mastodonConnection.profileUrl)"
                          >Open Mastodon profile</a
                        >
                      </p>
                      <ion-button
                        expand="block"
                        fill="outline"
                        :disabled="mastodonBusy"
                        @click="disconnectMastodon"
                        >Disconnect</ion-button
                      >
                    </template>
                    <template v-else>
                      <ion-item>
                        <ion-input
                          v-model="mastodonInstanceUrl"
                          label="Instance URL"
                          label-placement="stacked"
                          type="url"
                          placeholder="https://mastodon.social"
                          :disabled="!!mastodonPending"
                        />
                      </ion-item>
                      <template v-if="!mastodonPending">
                        <form @submit.prevent="connectMastodonToken">
                          <ion-item class="mb-4"
                            ><ion-input
                              v-model="mastodonToken"
                              label="Access token"
                              label-placement="stacked"
                              type="password"
                              autocomplete="off"
                              required
                          /></ion-item>
                          <ion-button
                            expand="block"
                            type="submit"
                            :disabled="mastodonBusy"
                            >Connect token</ion-button
                          >
                        </form>
                        <ion-button
                          expand="block"
                          fill="outline"
                          :disabled="mastodonBusy"
                          @click="beginMastodon"
                          >Authorize with Mastodon</ion-button
                        >
                      </template>
                      <form v-else @submit.prevent="finishMastodon">
                        <p class="mt-4 text-sm">
                          Authorize the app in your browser and paste the displayed code.
                        </p>
                        <ion-button
                          fill="clear"
                          @click="openProfile(mastodonPending.authorizationUrl)"
                          >Open authorization page</ion-button
                        >
                        <ion-item class="mb-4"
                          ><ion-input
                            v-model="mastodonCode"
                            label="Authorization code"
                            label-placement="stacked"
                            autocomplete="off"
                            required
                        /></ion-item>
                        <ion-button expand="block" type="submit" :disabled="mastodonBusy"
                          >Finish connection</ion-button
                        >
                        <ion-button
                          expand="block"
                          fill="outline"
                          @click="mastodonPending = null"
                          >Cancel</ion-button
                        >
                      </form>
                    </template>
                  </ion-card-content>
                </ion-card>
                <ion-card v-if="platform === 'farcaster'">
                  <ion-card-header>
                    <ion-card-title class="flex items-center gap-2"
                      ><FarcasterIcon
                        class="farcaster-monochrome h-6 w-6"
                      />Farcaster</ion-card-title
                    >
                    <ion-card-subtitle>{{
                      farcasterConnection
                        ? "Connected on this device"
                        : "Connect with a token or your FID wallet"
                    }}</ion-card-subtitle>
                  </ion-card-header>
                  <ion-card-content>
                    <template v-if="farcasterConnection">
                      <p class="mb-3">Connected as @{{ farcasterConnection.username }}</p>
                      <p v-if="farcasterProfileUrl" class="mb-3">
                        <a
                          :href="farcasterProfileUrl"
                          @click.prevent="openProfile(farcasterProfileUrl)"
                          >Open Farcaster profile</a
                        >
                      </p>
                      <ion-button
                        expand="block"
                        fill="outline"
                        :disabled="farcasterBusy"
                        @click="disconnectFarcaster"
                        >Disconnect</ion-button
                      >
                    </template>
                    <template v-else>
                      <p class="mb-3 text-sm text-stone-400">
                        Paste a token or sign with the wallet that owns your FID. Wallet
                        login requests a 1,000-day valid token.
                      </p>
                      <p class="mb-3 text-sm text-stone-400">
                        Yoou can copy it by opening
                        <a
                          href="https://farcaster.xyz/~/debug/admin-token"
                          target="_blank"
                          >this page</a
                        >
                        while you're logged in farcaster.
                      </p>
                      <form @submit.prevent="connectFarcaster(false)">
                        <ion-item class="mb-4">
                          <ion-input
                            v-model="farcasterToken"
                            label="Farcaster token"
                            label-placement="stacked"
                            type="password"
                            autocomplete="off"
                            required
                          />
                        </ion-item>
                        <ion-button expand="block" type="submit" :disabled="farcasterBusy"
                          >Connect token</ion-button
                        >
                      </form>
                      <ion-button
                        expand="block"
                        fill="outline"
                        :disabled="farcasterBusy"
                        @click="connectFarcaster(true)"
                        >Connect wallet</ion-button
                      >
                    </template>
                  </ion-card-content>
                </ion-card>
                <ion-card v-if="platform === 'bsky'">
                  <ion-card-header>
                    <ion-card-title class="flex items-center gap-2"
                      ><img
                        src="/assets/icon/bluesky.svg"
                        alt=""
                        class="platform-icon h-6 w-6"
                      />Bluesky</ion-card-title
                    >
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
                      <ion-button
                        expand="block"
                        :disabled="isConnectingBsky"
                        type="submit"
                      >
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
                    <p v-if="blueskyProfileUrl" class="mt-3">
                      <a
                        :href="blueskyProfileUrl"
                        @click.prevent="openProfile(blueskyProfileUrl)"
                        >Open Bluesky profile</a
                      >
                    </p>
                  </ion-card-content>
                </ion-card>

                <ion-card v-if="platform === 'lens'">
                  <ion-card-header>
                    <ion-card-title class="flex items-center gap-2"
                      ><span class="lens-icon-mobile"
                        ><img src="/assets/icon/lens.svg" alt="" /></span
                      >Lens</ion-card-title
                    >
                    <ion-card-subtitle>
                      {{
                        isLensConnected
                          ? "Connected account"
                          : "Connect a wallet to publish to Lens Chain"
                      }}
                    </ion-card-subtitle>
                  </ion-card-header>
                  <ion-card-content>
                    <div v-if="isLensConnected" class="mb-4 space-y-2">
                      <div class="min-w-0">
                        <p class="font-medium">
                          {{
                            lensAccount ? lensAccountLabel(lensAccount) : "Lens account"
                          }}
                        </p>
                        <p class="text-sm text-stone-400">
                          {{ shortLensAddress(lensAddress) }}
                        </p>
                      </div>
                      <p v-if="lensProfileUrl" class="mb-3">
                        <a
                          :href="lensProfileUrl"
                          @click.prevent="openProfile(lensProfileUrl)"
                          >Open Lens profile</a
                        >
                      </p>
                    </div>
                    <p v-if="!isLensConnected" class="mb-4 text-sm text-stone-400">
                      Connect your wallet, choose a Lens account, and sign in. The wallet
                      signs the authentication challenge and one-time Signless setup;
                      posts are then submitted without transaction signatures.
                      WalletConnect is used when no wallet is injected into the app.
                    </p>
                    <fieldset v-if="lensAccounts.length > 1" class="mb-4 space-y-2">
                      <legend class="mb-2">Lens account</legend>
                      <label
                        v-for="account in lensAccounts"
                        :key="account.address"
                        class="flex cursor-pointer items-center gap-3 rounded border p-3"
                        :class="
                          selectedLensAccount === account.address
                            ? 'border-blue-400 bg-stone-800'
                            : 'border-stone-600'
                        "
                      >
                        <input
                          v-model="selectedLensAccount"
                          class="accent-blue-500"
                          type="radio"
                          name="lens-account"
                          :value="account.address"
                        />
                        <div
                          class="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-stone-700"
                        >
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
                          <p class="truncate font-medium">
                            {{ lensAccountLabel(account) }}
                          </p>
                          <p class="text-sm text-stone-400">
                            {{ shortLensAddress(account.address) }}
                          </p>
                        </div>
                      </label>
                    </fieldset>
                    <ion-button
                      :fill="isLensConnected ? 'outline' : 'solid'"
                      expand="block"
                      :disabled="isConnectingLens || isDisconnectingLens"
                      @click="
                        isLensConnected ? disconnectLensAccount() : connectLensAccount()
                      "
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

                <ion-card v-if="platform === 'x'">
                  <ion-card-header>
                    <ion-card-title class="flex items-center gap-2"
                      ><img
                        src="/assets/icon/x.svg"
                        alt=""
                        class="platform-icon h-6 w-6"
                      />X via Buffer</ion-card-title
                    >
                    <ion-card-subtitle>
                      {{
                        isXConnected
                          ? "Connected on this device"
                          : "Connect an X channel using your Buffer API key"
                      }}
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
                      <ion-button
                        expand="block"
                        :disabled="isConnectingBuffer"
                        type="submit"
                      >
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
                      <p v-if="xProfileUrl" class="mb-3">
                        <a :href="xProfileUrl" @click.prevent="openProfile(xProfileUrl)"
                          >Open X profile</a
                        >
                      </p>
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
                      Android uses native HTTPS directly to Buffer; browser requests use
                      the CORS relay, which does not store the key. Media uploads to X use
                      native HTTPS on Android.
                    </p>
                  </ion-card-content>
                </ion-card>

                <ion-card v-if="platform === 'threads'">
                  <ion-card-header>
                    <ion-card-title class="flex items-center gap-2"
                      ><img
                        src="/assets/icon/threads.svg"
                        alt=""
                        class="platform-icon h-6 w-6"
                      />Threads</ion-card-title
                    >
                    <ion-card-subtitle>{{
                      threadsConnection
                        ? "Connected on this device"
                        : "Connect with a tester token or Buffer"
                    }}</ion-card-subtitle>
                  </ion-card-header>
                  <ion-card-content>
                    <form v-if="!threadsConnection" @submit.prevent="connectThreads">
                      <ion-item>
                        <ion-select
                          v-model="threadsMode"
                          label="Connection method"
                          label-placement="stacked"
                        >
                          <ion-select-option value="direct"
                            >Official Threads API</ion-select-option
                          >
                          <ion-select-option value="buffer">Buffer</ion-select-option>
                        </ion-select>
                      </ion-item>
                      <p
                        v-if="threadsMode === 'direct'"
                        class="my-3 text-sm text-stone-400"
                      >
                        Add and accept a Threads tester in your Meta app, then generate a
                        long-lived token in the Threads dashboard. Media posts require
                        temporary storage.
                      </p>
                      <ion-item class="mb-4">
                        <ion-input
                          v-model="threadsCredential"
                          :label="
                            threadsMode === 'direct'
                              ? 'Long-lived tester token'
                              : 'Buffer API key'
                          "
                          label-placement="stacked"
                          type="password"
                          autocomplete="off"
                          required
                        />
                      </ion-item>
                      <ion-button expand="block" type="submit" :disabled="threadsBusy">{{
                        threadsBusy ? "Connecting…" : "Connect Threads"
                      }}</ion-button>
                    </form>
                    <template v-else>
                      <p v-if="threadsConnection.mode === 'direct'" class="mb-3 text-sm">
                        Connected as @{{ threadsConnection.session.username }} via Threads
                        API
                      </p>
                      <template v-else>
                        <ion-item class="mb-3">
                          <ion-select
                            :value="threadsConnection.buffer.selectedChannelId"
                            label="Threads channel"
                            label-placement="stacked"
                            @ion-change="changeThreadsChannel"
                          >
                            <ion-select-option
                              v-for="channel in threadsConnection.buffer.channels"
                              :key="channel.id"
                              :value="channel.id"
                              >{{
                                channel.displayName || channel.name
                              }}</ion-select-option
                            >
                          </ion-select>
                        </ion-item>
                        <ion-button
                          class="mb-2"
                          expand="block"
                          fill="outline"
                          :disabled="threadsBusy"
                          @click="refreshThreadsChannelList"
                          >Refresh channels</ion-button
                        >
                      </template>
                      <p v-if="threadsProfileUrl" class="mb-3">
                        <a
                          :href="threadsProfileUrl"
                          @click.prevent="openProfile(threadsProfileUrl)"
                          >Open Threads profile</a
                        >
                      </p>
                      <ion-button
                        expand="block"
                        fill="outline"
                        :disabled="threadsBusy"
                        @click="disconnectThreads"
                        >Disconnect</ion-button
                      >
                    </template>
                  </ion-card-content>
                </ion-card>
              </div>
            </div>

            <ion-card>
              <ion-card-header>
                <ion-card-title class="flex items-center gap-2"
                  ><ion-icon :icon="serverOutline" aria-hidden="true" />Temporary media
                  storage</ion-card-title
                >
                <ion-card-subtitle
                  >One S3-compatible provider per device</ion-card-subtitle
                >
              </ion-card-header>
              <ion-card-content>
                <p class="mb-3 text-sm text-stone-400">
                  Configure your bucket to expire the localcrosspost/ prefix within seven
                  days. Disconnecting does not remove uploaded files. Credentials stay on
                  this device.
                </p>
                <template v-if="storageConnection || storageUnreadable">
                  <p v-if="storageConnection">
                    {{ storageConnection.provider.toUpperCase() }}:
                    {{ storageConnection.bucket }}
                  </p>
                  <p v-else>
                    The saved storage connection could not be read. Disconnect it before
                    reconnecting.
                  </p>
                  <ion-button fill="outline" @click="disconnectStorage"
                    >Disconnect storage</ion-button
                  >
                </template>
                <form v-else @submit.prevent="connectStorage">
                  <ion-item
                    ><ion-select
                      v-model="storageForm.provider"
                      label="Provider"
                      label-placement="stacked"
                      ><ion-select-option value="s3">AWS S3</ion-select-option
                      ><ion-select-option value="r2">Cloudflare R2</ion-select-option
                      ><ion-select-option value="tigris">Tigris</ion-select-option
                      ><ion-select-option value="oci"
                        >Oracle Cloud (OCI)</ion-select-option
                      ></ion-select
                    ></ion-item
                  >
                  <ion-item
                    ><ion-input
                      v-model="storageForm.endpoint"
                      label="HTTPS endpoint"
                      label-placement="stacked"
                      placeholder="https://account.r2.cloudflarestorage.com"
                      required
                  /></ion-item>
                  <ion-item
                    ><ion-input
                      v-model="storageForm.region"
                      label="Region"
                      label-placement="stacked"
                      required
                  /></ion-item>
                  <ion-item
                    ><ion-input
                      v-model="storageForm.bucket"
                      label="Bucket"
                      label-placement="stacked"
                      required
                  /></ion-item>
                  <ion-item
                    ><ion-input
                      v-model="storageForm.accessKeyId"
                      label="Access key ID"
                      label-placement="stacked"
                      required
                  /></ion-item>
                  <ion-item
                    ><ion-input
                      v-model="storageForm.secretAccessKey"
                      label="Secret access key"
                      label-placement="stacked"
                      type="password"
                      required
                  /></ion-item>
                  <ion-button
                    class="mt-4"
                    expand="block"
                    type="submit"
                    :disabled="isConnectingStorage"
                    >{{
                      isConnectingStorage ? "Connecting…" : "Connect storage"
                    }}</ion-button
                  >
                </form>
              </ion-card-content>
            </ion-card>
          </template>
        </section>
        <section
          v-show="activeTab === 'import'"
          id="import-panel"
          role="tabpanel"
          aria-labelledby="import-tab"
        >
          <h1 class="mb-2 text-2xl font-semibold">Import from self-hosted</h1>
          <p class="mb-4 text-sm text-stone-400">
            Connect over HTTPS to copy your saved connections to this device. Connections
            from the instance overwrite conflicting local connections; other local
            connections are kept. Only use an instance you trust. Some providers rotate
            session tokens, so you may need to reconnect on one device later.
          </p>
          <form @submit.prevent="importConnections">
            <ion-item>
              <ion-input
                v-model="importUrl"
                label="Instance URL"
                label-placement="stacked"
                type="url"
                placeholder="https://crosspost.example.com"
                required
              />
            </ion-item>
            <ion-item>
              <ion-input
                v-model="importUsername"
                label="Username"
                label-placement="stacked"
                autocomplete="username"
                required
              />
            </ion-item>
            <ion-item class="mb-4">
              <ion-input
                v-model="importPassword"
                label="Password"
                label-placement="stacked"
                type="password"
                autocomplete="current-password"
                required
              />
            </ion-item>
            <ion-button expand="block" type="submit" :disabled="importBusy">
              {{ importBusy ? "Importing…" : "Import connections" }}
            </ion-button>
          </form>
        </section>
        <section v-show="activeTab === 'settings'" aria-label="Settings">
          <h1 class="mb-4 text-2xl font-semibold">Settings</h1>
          <label class="mb-5 flex items-center justify-between gap-4">
            <span>Remember selected posting platforms</span>
            <input
              type="checkbox"
              :checked="rememberPlatforms"
              @change="setRememberPlatforms(($event.target as HTMLInputElement).checked)"
            />
          </label>
          <label class="block">
            <span class="mb-2 block">Theme</span>
            <select
              class="theme-select w-full rounded border p-3"
              :value="theme"
              @change="changeTheme"
            >
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <p v-if="preferenceError" role="alert" class="mt-3">{{ preferenceError }}</p>
        </section>
        <section
          v-show="activeTab === 'about'"
          id="about-panel"
          role="tabpanel"
          aria-labelledby="about-tab"
        >
          <h1 class="mb-4 text-2xl font-semibold">About LocalCrosspost</h1>
          <p class="mb-4 text-sm text-stone-300">
            LocalCrosspost preserves the cross-posting feature of the discontinued legacy
            Yup product. It is an independent, local-first app and does not require the
            old Yup service.
          </p>
          <h2 class="mb-2 text-lg font-medium">How to use it</h2>
          <ol class="list-decimal space-y-2 pl-5 text-sm text-stone-300">
            <li>
              Open Connections and connect the platforms you want to use. X requires a
              Buffer API key and a connected X channel.
            </li>
            <li>
              Open Cross-post, tap Create post, choose your platforms, and write your
              post. Add supported media if you like.
            </li>
            <li>
              Publish and check the result for each platform. Your connections remain on
              this device.
            </li>
          </ol>
          <p class="mt-4 text-sm text-stone-400">
            Android encrypts connection secrets using the device's secure storage.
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
        <button
          v-for="tab in tabs"
          :id="`${tab.id}-tab`"
          :key="tab.id"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab.id"
          :aria-controls="`${tab.id}-panel`"
          :class="{ active: activeTab === tab.id }"
          :disabled="importBusy"
          @click="activeTab = tab.id"
        >
          <ion-icon :icon="tab.icon" aria-hidden="true" />
          <span>{{ tab.label }}</span>
        </button>
      </nav>
    </ion-footer>
  </ion-page>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, reactive, ref } from "vue";
import { Browser } from "@capacitor/browser";
import FarcasterIcon from "icons/src/farcaster.vue";
import MastodonIcon from "icons/src/mastodon.vue";
import ConnectionOrderHandle from "shared/src/components/ConnectionOrderHandle.vue";
import { CONNECTION_LABELS, useConnectionOrder } from "shared/src/utils/connection-order";
import {
  IonButton,
  IonButtons,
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
import { chatbubbleEllipsesOutline, cloudDownloadOutline, linkOutline, informationCircleOutline, settingsOutline, serverOutline } from "ionicons/icons";
import { mobilePreferences } from "@/utils/preferences";
import { useMainStore, openPostModal } from "@/store/main";
import {
  connectBlueSky,
  disconnectBlueSky,
  getStoredBlueskyHandle,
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
import { connectLocalThreads, disconnectLocalThreads, getLocalThreadsConnection, type LocalThreadsConnection } from "shared/src/utils/requests/local-threads";
import { bufferProfileUrl, profileUrl } from "shared/src/utils/requests/profile-url";
import { createFarcasterAuthRequest, farcasterAuthMessage, type FarcasterConnection } from "shared/src/utils/requests/farcaster-api";
import { connectLocalFarcaster, connectLocalFarcasterWallet, disconnectLocalFarcaster, getLocalFarcasterConnection } from "shared/src/utils/requests/local-farcaster";
import { importSelfhostConnections } from "shared/src/utils/requests/selfhost-import";
import { connectLocalMastodonToken, disconnectLocalMastodon, finishLocalMastodonOAuth, getLocalMastodon, startLocalMastodonOAuth } from "shared/src/utils/requests/local-mastodon";
import type { MastodonConnection, MastodonOAuth } from "shared/src/utils/requests/mastodon-api";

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
  { id: "import", label: "Import", icon: cloudDownloadOutline },
  { id: "about", label: "About", icon: informationCircleOutline },
] as const;
const activeTab = ref<(typeof tabs)[number]["id"] | "settings">("crosspost");
const { theme, rememberPlatforms, preferenceError, setRememberPlatforms } = mobilePreferences;
const changeTheme = (event: Event) => {
  const value = (event.target as HTMLSelectElement).value;
  if (value === "system" || value === "light" || value === "dark") mobilePreferences.setTheme(value);
};
const connectionList = ref<HTMLElement | null>(null);
const { order: connectionOrder, orderError, keyboardMove } = useConnectionOrder(connectionList);
const store = useMainStore();
const bskyHandle = ref("");
const connectedBlueskyHandle = ref("");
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
const threadsConnection = ref<LocalThreadsConnection | null>(null);
const threadsMode = ref<"direct" | "buffer">("direct");
const threadsCredential = ref("");
const threadsBusy = ref(false);
const farcasterConnection = ref<FarcasterConnection | null>(null);
const farcasterToken = ref("");
const farcasterBusy = ref(false);
const mastodonConnection = ref<MastodonConnection | null>(null);
const mastodonInstanceUrl = ref("");
const mastodonToken = ref("");
const mastodonCode = ref("");
const mastodonBusy = ref(false);
const mastodonPending = ref<{ authorizationUrl: string; pending: MastodonOAuth } | null>(null);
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
const canCrossPost = computed(() => isBskyConnected.value || isLensConnected.value || isXConnected.value || !!threadsConnection.value || !!farcasterConnection.value || !!mastodonConnection.value);
const blueskyProfileUrl = computed(() => isBskyConnected.value ? profileUrl("bsky", connectedBlueskyHandle.value) : undefined);
const lensProfileUrl = computed(() => isLensConnected.value ? profileUrl("lens", lensAccount.value?.handle) : undefined);
const farcasterProfileUrl = computed(() => profileUrl("farcaster", farcasterConnection.value?.username));
const xProfileUrl = computed(() => bufferProfileUrl("x", bufferConnection.value?.channels.find((channel) => channel.id === bufferConnection.value?.selectedChannelId)));
const threadsProfileUrl = computed(() => {
  const connection = threadsConnection.value;
  if (!connection) return undefined;
  return connection.mode === "direct"
    ? profileUrl("threads", connection.session.username)
    : bufferProfileUrl("threads", connection.buffer.channels.find((channel) => channel.id === connection.buffer.selectedChannelId));
});
const settingsModal = ref(false);
const toastOpen = ref(false);
const toastMessage = ref("");
const connectionsReady = ref(false);
const connectionLoadError = ref("");
const importUrl = ref("");
const importUsername = ref("");
const importPassword = ref("");
const importBusy = ref(false);

const showToast = (message: string) => {
  toastMessage.value = message;
  toastOpen.value = true;
};
const openProfile = async (url: string) => {
  try {
    await Browser.open({ url });
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Could not open profile.");
  }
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
    connectedBlueskyHandle.value = await getStoredBlueskyHandle() ?? "";
    isLensConnected.value = !!store.userData.connected?.lens;
    lensAccount.value = await getStoredLensAccountProfile() ?? null;
    lensAddress.value = lensAccount.value?.address || "";
    bufferConnection.value = await getStoredBufferConnection() ?? null;
    threadsConnection.value = await getLocalThreadsConnection() ?? null;
    farcasterConnection.value = await getLocalFarcasterConnection() ?? null;
    mastodonConnection.value = await getLocalMastodon() ?? null;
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

const connectMastodonToken = async () => {
  mastodonBusy.value = true;
  try {
    mastodonConnection.value = await connectLocalMastodonToken(mastodonInstanceUrl.value, mastodonToken.value);
    mastodonToken.value = "";
    if (store.userData.connected) store.userData.connected.mastodon = true;
    showToast("Connected Mastodon.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Could not connect Mastodon.");
  } finally { mastodonBusy.value = false; }
};

const beginMastodon = async () => {
  mastodonBusy.value = true;
  try {
    mastodonPending.value = await startLocalMastodonOAuth(mastodonInstanceUrl.value);
    await Browser.open({ url: mastodonPending.value.authorizationUrl });
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Could not start Mastodon authorization.");
  } finally { mastodonBusy.value = false; }
};

const finishMastodon = async () => {
  if (!mastodonPending.value) return;
  mastodonBusy.value = true;
  try {
    mastodonConnection.value = await finishLocalMastodonOAuth(mastodonPending.value.pending, mastodonCode.value);
    mastodonCode.value = "";
    mastodonPending.value = null;
    if (store.userData.connected) store.userData.connected.mastodon = true;
    showToast("Connected Mastodon.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Could not finish Mastodon authorization.");
  } finally { mastodonBusy.value = false; }
};

const disconnectMastodon = async () => {
  mastodonBusy.value = true;
  try {
    await disconnectLocalMastodon();
    mastodonConnection.value = null;
    if (store.userData.connected) store.userData.connected.mastodon = false;
    showToast("Disconnected Mastodon.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Could not disconnect Mastodon.");
  } finally { mastodonBusy.value = false; }
};

const importConnections = async () => {
  importBusy.value = true;
  try {
    const count = await importSelfhostConnections(importUrl.value, importUsername.value, importPassword.value);
    mobilePreferences.saveImportDetails(importUrl.value, importUsername.value);
    connectionsReady.value = false;
    await loadConnections();
    showToast(connectionLoadError.value
      ? "Connections imported, but the connection list could not be refreshed."
      : `Successfully imported ${count} connection${count === 1 ? "" : "s"}.`);
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Could not import connections.");
  } finally {
    importPassword.value = "";
    importBusy.value = false;
  }
};

const connectFarcaster = async (wallet: boolean) => {
  farcasterBusy.value = true;
  try {
    if (wallet) {
      const request = createFarcasterAuthRequest();
      const { signWalletMessage } = await import("shared/src/utils/requests/lens");
      const signature = await signWalletMessage(farcasterAuthMessage(request));
      farcasterConnection.value = await connectLocalFarcasterWallet(request, signature);
    } else {
      farcasterConnection.value = await connectLocalFarcaster(farcasterToken.value);
    }
    farcasterToken.value = "";
    if (store.userData.connected) store.userData.connected.farcaster = true;
    showToast("Connected Farcaster.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Could not connect Farcaster.");
  } finally {
    farcasterBusy.value = false;
  }
};

const disconnectFarcaster = async () => {
  farcasterBusy.value = true;
  try {
    await disconnectLocalFarcaster();
    farcasterConnection.value = null;
    if (store.userData.connected) store.userData.connected.farcaster = false;
    showToast("Disconnected Farcaster.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Could not disconnect Farcaster.");
  } finally {
    farcasterBusy.value = false;
  }
};

const connectThreads = async () => {
  threadsBusy.value = true;
  try {
    threadsConnection.value = await connectLocalThreads(threadsMode.value, threadsCredential.value);
    threadsCredential.value = "";
    if (store.userData.connected) store.userData.connected.threads = true;
    showToast("Connected Threads.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Could not connect Threads.");
  } finally {
    threadsBusy.value = false;
  }
};

const disconnectThreads = async () => {
  threadsBusy.value = true;
  try {
    await disconnectLocalThreads();
    threadsConnection.value = null;
    if (store.userData.connected) store.userData.connected.threads = false;
    showToast("Disconnected Threads.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Could not disconnect Threads.");
  } finally {
    threadsBusy.value = false;
  }
};

const refreshThreadsChannelList = async () => {
  threadsBusy.value = true;
  try {
    threadsConnection.value = { mode: "buffer", buffer: await refreshBufferChannels("threads") };
    showToast("Threads channels refreshed.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Could not refresh Threads channels.");
  } finally {
    threadsBusy.value = false;
  }
};

const changeThreadsChannel = async (event: CustomEvent<{ value: unknown }>) => {
  if (typeof event.detail.value !== "string" || threadsConnection.value?.mode !== "buffer"
    || event.detail.value === threadsConnection.value.buffer.selectedChannelId) return;
  try {
    threadsConnection.value = { mode: "buffer", buffer: await selectBufferChannel(event.detail.value, "threads") };
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Could not select the Threads channel.");
  }
};

const connectStorage = async () => {
  isConnectingStorage.value = true;
  try {
    await connectStoredStorage({ ...storageForm });
    storageConnection.value = await getStoredStorageConnection() ?? null;
    storageUnreadable.value = false;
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
  if (connected) {
    bskyAppPassword.value = "";
    connectedBlueskyHandle.value = await getStoredBlueskyHandle() ?? "";
  }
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
    platforms: rememberPlatforms.value ? mobilePreferences.selectedPlatforms.value : LOCAL_POSTING_PLATFORMS,
  });
};
</script>

<style scoped>
.page-content {
  --padding-top: 0px;
}
.theme-select {
  background: var(--ion-item-background, var(--ion-background-color));
  color: var(--ion-text-color);
  border-color: var(--ion-color-step-300);
}
.page-content .text-stone-400,
.page-content .text-stone-300 {
  color: var(--app-muted-color);
}
.platform-icon {
  filter: var(--app-platform-icon-filter);
}
:deep(.farcaster-monochrome circle) {
  display: none;
}

:deep(.farcaster-monochrome path) {
  fill: currentColor;
}
.lens-icon-mobile {
  display: inline-block;
  width: 31px;
  height: 20px;
  overflow: hidden;
}
.lens-icon-mobile img {
  width: 80px;
  max-width: none;
}
.lens-icon-mobile img {
  filter: var(--app-lens-icon-filter);
}
.mobile-tabs {
  display: flex;
  padding-bottom: var(--ion-safe-area-bottom, 0);
  background: var(--ion-toolbar-background, var(--ion-background-color, #fff));
  border-top: 1px solid var(--ion-color-step-150, #383838);
}
.mobile-tabs button {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 8px 4px;
  background: transparent;
  color: var(--ion-color-step-600, #999);
  font-size: 12px;
}
.mobile-tabs button.active {
  color: var(--ion-color-primary);
}
.mobile-tabs ion-icon {
  font-size: 23px;
}
</style>
