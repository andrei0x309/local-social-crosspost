# LocalCrosspost

LocalCrosspost is a self-hosted cross-posting app for web and Android. The web
server stores encrypted provider credentials and sends posts directly to supported
platform APIs. The Android app remains a separate local-first client.

## Workspaces

- `apps/selfhost` - Nuxt server-rendered self-hosted web app
- `apps/mobile` - Ionic Vue Android app
- `packages/shared` - provider clients and shared types
- `packages/components` and `packages/icons` - shared UI

## Development

Install dependencies with Bun from the repository root using `bun install`. Start
the self-hosted web app with `bun run dev` or build it with `bun run build`.
`bun run build:all` builds every workspace; `bun run build:mobile` builds Android's
web bundle.

`bun run lint` runs Biome and `bun run format` formats supported files. Vue files
remain on Prettier; generated Android and build files are excluded. Existing
source code has Biome lint violations that have not yet been cleaned up.
The standalone shared-package type-check also reports missing wallet libraries in
discontinued Yup-era code; the current mobile and self-host app checks do not use it.

The self-hosted app uses SQLite at `apps/selfhost/data/localcrosspost.db` by default.
Set `APP_DATA_DIR` to change the data directory. Its AES-256-GCM key is generated
there on first use, so back up the entire directory together. For Supabase or Neon,
set `DATABASE_URL` to a PostgreSQL connection string and provide a stable
`APP_ENCRYPTION_KEY` (32 bytes encoded as hex or base64). Never rotate or lose that
key without re-entering every connected provider credential.

Use the dual-dialect Drizzle schema tooling from `apps/selfhost`:

```powershell
Set-Location apps/selfhost
bun run db:generate
bun run db:push
```

The selected dialect follows `DATABASE_URL`: SQLite when empty, PostgreSQL when it
contains a PostgreSQL URL. On first startup, the app creates its tables and allows
one initial administrator signup. The administrator can then add regular users or
read-only demo users. Demo accounts have an isolated empty workspace and cannot
publish, modify connections, export credentials, or change settings.

To run with Docker, use `docker compose up --build` from the repository root and
open `http://localhost:3000`. SQLite data and its generated encryption key persist
in the `localcrosspost-data` volume. For a serverless PostgreSQL deployment, set
`DATABASE_URL` and `APP_ENCRYPTION_KEY` in the host's environment instead.

The self-hosted web app supports Bluesky, Mastodon, Lens, Farcaster, X via Buffer, and Threads via
Buffer or the official Threads API. It encrypts provider
passwords, API keys, and access/refresh tokens in the database with AES-256-GCM. Lens
uses the Palus public Lens app ID; it does not require you to register your own app.
The wallet signs an authentication challenge and enables Signless on the selected Lens
account with a one-time wallet-approved transaction. Later posts do not need a wallet
signature. WalletConnect is used when there is no injected wallet; set
`VITE_WALLETCONNECT_PROJECT_ID` in `apps/selfhost/.env`. Wallet keys remain in the wallet.

The self-hosted app refreshes expired Bluesky and Lens sessions. It uploads images to
Bluesky and Lens and uploads supported images, video, and PDF media to Buffer before
publishing. Buffer channels are cached until explicitly refreshed to limit API calls.
Android keeps its own provider connections in encrypted secure storage backed
by Android Keystore, including WalletConnect session storage. Connections from
earlier development builds must be reconnected; old local-storage data is not
migrated or removed automatically. To remove it, clear the app's Android data
before reconnecting; this deletes all app data. Secure-storage data is excluded
from Android backup and device transfer, so reconnect on a new device
or after reinstalling. Native Android requests use
Capacitor's HTTPS client.
The pinned secure-storage plugin is patched to fail closed if Android Keystore
or a storage write fails; retain that patch when updating the plugin.

Mastodon can be connected using an access token or the authorization-code flow.
Enter the HTTPS origin of your instance; authorization shows a code to paste back
into the app. The self-hosted server permits public instance addresses only, pins
DNS during each request, and does not follow redirects. Android uses native HTTPS.
Mastodon accepts up to four attachments; Android limits each to 40 MB.

Android's Import tab copies connections from your account on a trusted self-hosted
instance. Enter its HTTPS URL and login credentials; redirects are not followed.
Imported connections overwrite matching local connections (including the alternate
Threads connection method), while unrelated connections remain. The import includes
provider tokens and storage credentials. Some providers rotate session tokens: a
copied session, especially Lens, may later require reconnecting on one device.
Connection cards can be reordered using their drag handles (or arrow keys); the
order is stored independently in each browser or on each Android device.
The Android toolbar's settings button offers system, light, and dark themes and
an option to remember selected posting platforms on that device.
Android schedules a daily background refresh of Lens and direct Threads credentials
using WorkManager when the device is online. Android may delay or suspend background
work, especially after force-stop; open the app again to resume it. Failures are
logged and retried. Bluesky can sign in again using its saved app password; Buffer,
Farcaster, and Mastodon do not have a refreshable token in this app.

For self-hosting, set `CREDENTIAL_REFRESH_SECRET` to 32–512 random URL-safe
characters in the server environment (or the Docker Compose environment). Configure
an external scheduler to call the global endpoint using GET or POST, for example
every six minutes:

```sh
curl -X POST "https://YOUR_HOST/api/credentials/refresh?secret=YOUR_SECRET"
```

With an API prefix, use `/<prefix>/api/credentials/refresh` instead. Each run
processes at most three non-demo accounts with Lens or direct Threads connections,
ordered by their last refresh attempt; attempts are recorded even when they fail so
other accounts are not starved. The endpoint permits one global run every five
minutes. HTTP 200 can include failed results; monitor each account's response.
A changed or disconnected connection is not overwritten by an older scheduled result.
Imported sessions are independent: refreshing one device does not synchronize
the other.

The URL secret grants refresh access for all accounts. Use HTTPS, disable or redact
query-string logging in the scheduler, proxy and server, and do not share the URL.
Rotate the environment secret if it is exposed. Ordinary account API tokens cannot
call the global scheduler.

### Temporary storage

Each user can connect one S3-compatible bucket in the self-hosted app, and one
separately on each Android device. The connection is checked by writing, reading
through a signed URL, and deleting a small test object. Self-hosted credentials
are encrypted in the database; Android stores them in secure storage.
Use credentials limited to reading, writing and deleting the `localcrosspost/`
prefix. Disconnect the current provider before connecting a different one.

Enter the provider's S3-compatible HTTPS endpoint, region, bucket, access key ID
and secret access key:

- AWS S3: `https://s3.<region>.amazonaws.com`, with the bucket's AWS region.
- Cloudflare R2: `https://<account-id>.r2.cloudflarestorage.com`, region `auto`.
- Tigris: `https://fly.storage.tigris.dev`, region `auto`.
- Oracle Cloud: `https://<namespace>.compat.objectstorage.<region>.oraclecloud.com`,
  with the OCI region and a Customer Secret Key.

Storage helpers create unguessable object names under `localcrosspost/` and
24-hour signed GET URLs. Anyone holding a URL can read its object until it expires.
The app does not change bucket settings and URL expiry does **not** delete objects.
Configure an object lifecycle rule for that prefix to expire files within seven
days. Disconnecting does not remove previously uploaded files. Existing Buffer
uploads go directly to Buffer and do not require a storage connection; the
official Threads API uses the storage connection for media.

### Threads

Choose either Buffer or the official API for the Threads connection. To use
Buffer, connect a Threads channel in Buffer and enter your Buffer API key.
Channel discovery is cached separately from X and only refreshed on request.

For the official API, create a Meta app with the Threads use case. Add your
account as a Threads Tester, accept the invitation in Threads website
permissions, and generate a long-lived user access token in the Threads app
dashboard. Paste the token into LocalCrosspost; do not enter the app secret.
The tester must grant `threads_basic` and `threads_content_publish`. Tokens
expire after 60 days and can be refreshed after 24 hours; LocalCrosspost
refreshes them while posting after the connection is at least 25 hours old.
If the token or permissions expire, generate a new token and reconnect.
For media, the app checks processing immediately and then uses bounded backoff;
the actual processing time still depends on Threads.

Text posts work without storage. For official API media posts, connect temporary
storage first: LocalCrosspost uploads the files and sends Threads 24-hour signed
URLs. JPEG/PNG images are limited to 8 MB, and MP4/MOV videos to 100 MB in
this app. Up to 10 files form a carousel. Successful posts trigger cleanup;
failed or interrupted posts can leave files for the bucket lifecycle rule.
Buffer uses its own upload API instead. Multi-post threads on the Threads
platform are not supported yet.

Meta can take several minutes to process media. Keep the app open while posting.
Self-hosted servers and serverless hosts must allow long-running requests
(potentially up to nine minutes for a carousel); a host with a shorter request
timeout may interrupt publishing. If publication cannot be confirmed, check
Threads before retrying to avoid duplicate posts.

Buffer media uploads support images up to 10 MB (GIFs up to 15 MB), and videos
up to 100 MB in this app. Bluesky and Lens currently accept images only.

### Farcaster

Connect using an existing Farcaster API token or sign with the wallet that owns
your FID. The wallet flow creates a long-lived token with the same 1,000-day
requested lifetime as the Farcaster login example. This token grants access to
your Farcaster account, not just posting; keep it private. Disconnecting removes
the local copy but does not revoke the token with Farcaster.

Farcaster posts support up to 1,024 UTF-8 bytes and two image or video embeds.
Images (up to 10 MB) and videos (up to 5 MB) are uploaded to Farcaster's media
hosting rather than temporary storage. Multi-post threads on Farcaster are not
supported. Farcaster's client API and upload endpoints are not a public,
versioned developer API and may change. If a cast cannot be confirmed, check
your connected profile before retrying.

The self-hosted header includes a light/dark switch; its preference is saved in
the browser. The Settings tab can remember selected posting platforms per account
across browsers. The API tab creates and revokes account-scoped tokens for listing
connection status and publishing posts; it includes request examples and limits.
Tokens are shown only once and should be kept secret and used over HTTPS.
An administrator can set an optional instance-wide external API prefix in Settings:
for example, `private-api` changes token URLs to `/private-api/api/posts` and
`/private-api/api/connections`. Existing token clients must update their URLs;
the web app's internal API stays unchanged. A prefix reduces discoverability but is
not authentication. The external X identifier is `x`; the old `buffer` input is
accepted as a compatibility alias.

Both composers can optionally copy the common text and media into independent
platform-specific drafts. Posting progress is shown per platform; after a partial
success, retrying targets failed platforms only. Check the destination first when
a result is uncertain, to avoid duplicating a post.

Build an Android debug APK from `apps/mobile`:

```powershell
Set-Location apps/mobile
bun run build
bunx cap sync android
bun run android-res-new
Set-Location android
.\gradlew.bat assembleDebug
```

The APK is written to
`apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`. Android targets API
37 and requires Android SDK 37 and Java 21. Android resources are generated from
`apps/mobile/assets/logo.png`; regenerate them after changing the logo.
