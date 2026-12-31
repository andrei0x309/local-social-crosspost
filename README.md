<div align="center">
  <img src="apps/mobile/resources/android/icon_512_v2.png" alt="LocalCrosspost logo" width="120" />
  <h1>LocalCrosspost</h1>
</div>

LocalCrosspost is a self-hosted, local-first cross-posting application for the web and Android. It lets you publish text, images, and videos simultaneously to multiple social networks without relying on a third-party SaaS intermediary.

- **Self-Hosted Web App (`apps/selfhost`):** A Nuxt application that stores encrypted provider credentials on your own server (SQLite or PostgreSQL) and exposes a personal REST API for automation.
- **Local-First Android App (`apps/mobile`):** An Ionic/Capacitor Android client that keeps all credentials encrypted on-device via Android Keystore and communicates directly with social providers.

## Background & Migration from Yup Live

LocalCrosspost is the successor to **[Yup Live](https://github.com/andrei0x309/yup-live)** (now archived). Following the acquisition of Yup by thirdweb and the sunsetting of the `yup.io` backend services, the multi-platform social feed, notifications, and token features were retired. LocalCrosspost preserves and modernizes the core cross-posting functionality as an independent, self-hosted and local-first tool that does not depend on any centralized Yup infrastructure.

## Supported Platforms

| Platform        | Connection Method                    | Media Support                                                                       | Threads          |
| :-------------- | :----------------------------------- | :---------------------------------------------------------------------------------- | :--------------- |
| **Bluesky**     | App Password                         | Up to 4 images (max 1 MB each)                                                      | Yes              |
| **Lens**        | EVM Wallet (Signless enabled)        | Up to 10 images                                                                     | Yes              |
| **X (Twitter)** | Buffer API Key                       | Images (10 MB), GIFs (15 MB), Videos (100 MB), PDFs                                 | Yes (via Buffer) |
| **Threads**     | Official Threads API _or_ Buffer API | Official API: JPEG/PNG (8 MB), MP4/MOV (100 MB) via S3 storage<br>Buffer: Same as X | No               |
| **Mastodon**    | Access Token or OAuth Code Flow      | Up to 4 images, videos, or audio files (max 40 MB on Android)                       | No               |
| **Farcaster**   | API Token or FID Wallet Signature    | Up to 2 images (10 MB) or videos (5 MB)                                             | No               |

## Features

- **Per-Platform Drafts:** Compose a shared post or customize text and media independently for each target network.
- **Partial Retry Handling:** Live per-platform publishing progress; if one network fails, retries only target failed destinations to prevent duplicate posts.
- **Android Share Target:** Share links directly from other Android apps into the LocalCrosspost composer.
- **Self-Host Sync:** Import saved provider connections from your self-hosted web instance into the Android app over HTTPS.
- **External Automation API:** Generate account-scoped Bearer tokens (`lc_...`) in the self-hosted web app to publish posts programmatically via `multipart/form-data`.
- **Multi-User & Demo Roles:** The first registered user becomes the administrator and can create standard or read-only demo accounts.

---

## Quick Start (Self-Hosted Web)

### 1. Docker Compose (Recommended)

```bash
docker compose up --build -d
```

Open `http://localhost:3000` and register the initial administrator account. Public registration closes automatically once the first account is created. SQLite data and the auto-generated encryption key persist in the `localcrosspost-data` volume.

### 2. Local Development

Requires [Bun](https://bun.sh) (`>= 1.4.3`) and Node.js (`>= 20.19.0`).

```bash
bun install
bun run dev
```

To use PostgreSQL (e.g., Supabase or Neon) instead of local SQLite, copy `apps/selfhost/.env.example` to `apps/selfhost/.env` and configure:

- `DATABASE_URL`: Your PostgreSQL connection string.
- `APP_ENCRYPTION_KEY`: A 32-byte key encoded as 64 hex characters or 44-character base64 (required for PostgreSQL).
- `CREDENTIAL_REFRESH_SECRET` _(Optional)_: A 32–512 character secret used to trigger scheduled background token refreshes for Lens and Threads.

---

## Building the Android App

Building the Android APK requires **Android SDK 37** and **Java 21**.

1. _(Optional)_ To enable Lens WalletConnect logins on devices without an injected wallet, copy `apps/mobile/.env.example` to `apps/mobile/.env` and set `VITE_WALLETCONNECT_PROJECT_ID`.
2. Build the web assets, sync Capacitor, and assemble the debug APK:

```bash
bun install
cd apps/mobile
bun run build
bunx cap sync android
cd android
./gradlew assembleDebug   # Use .\gradlew.bat assembleDebug on Windows
```

The output APK is generated at `apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`.

---

## Documentation

- **[Architecture & Technical Guide](ARCHITECTURE.md):** Monorepo structure, security/encryption design, provider integration details, S3 temporary storage setup, and background token refresh configuration.
- **[Privacy Policy](PRIVACY_POLICY.md):** Data handling, storage, and third-party provider disclosures.
- **[Child Safety Standards](CSAE.md):** Safety and compliance policy for Google Play.
