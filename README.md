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
one initial administrator signup. The administrator can then add other users.

To run with Docker, use `docker compose up --build` from the repository root and
open `http://localhost:3000`. SQLite data and its generated encryption key persist
in the `localcrosspost-data` volume. For a serverless PostgreSQL deployment, set
`DATABASE_URL` and `APP_ENCRYPTION_KEY` in the host's environment instead.

The self-hosted web app supports Bluesky, Lens, and X via Buffer. It encrypts provider
passwords, API keys, and access/refresh tokens in the database with AES-256-GCM. Lens
uses the Palus public Lens app ID; it does not require you to register your own app.
The wallet signs an authentication challenge and enables Signless on the selected Lens
account with a one-time wallet-approved transaction. Later posts do not need a wallet
signature. WalletConnect is used when there is no injected wallet; set
`VITE_WALLETCONNECT_PROJECT_ID` in `apps/selfhost/.env`. Wallet keys remain in the wallet.

The self-hosted app refreshes expired Bluesky and Lens sessions. It uploads images to
Bluesky and Lens and uploads supported images, video, and PDF media to Buffer before
publishing. Buffer channels are cached until explicitly refreshed to limit API calls.
Android keeps its own provider connections locally; its Buffer key and channel
selection are unencrypted in local storage, and native Android requests use
Capacitor's HTTPS client.

The self-hosted header includes a light/dark switch; its preference is saved in
the browser.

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
