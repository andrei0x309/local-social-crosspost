# Yup - Live Turborepo

> Yup's original backend was discontinued after the 2025 acquisition. This repository is being repurposed as a local-first cross-posting app while retaining the Yup Live branding for now.

A Turborepo monorepo containing the Yup Live web and Android apps, shared components,
and shared utilities. Legacy feed and profile screens remain during the migration.

## Deployments and Binaries

- [CrossPost web app](https://crosspost.pages.dev/)
- [Source code](https://github.com/andrei0x309/yup-live)

## Structure

- `apps/yup-live` -  Vite Vue3 SSG WebApp YUP-Live
- `apps/yup-live-mobile` - Ionic Vue3 YUP-Live Mobile application
- `packages/shared` - TS types/utils and other shared code
- `packages/components` - shared components
- `packages/icons` - shared icon components

## Development

This repository uses Bun for workspace installs and scripts. Install Bun, then run
`bun install` from the repository root. Start the web app with `bun run dev`, or build
with `bun run build` (web) and `bun run build:all` (all workspaces). For Android,
build a debug APK from `apps/yup-live-mobile` with:

```powershell
bun run build
bunx cap sync android
cd android
.\gradlew.bat assembleDebug
```

The APK is written to
`apps/yup-live-mobile/android/app/build/outputs/apk/debug/app-debug.apk`. The Android
project compiles and targets API 37 and requires Android SDK 37 and Java 21.

The `CI` helper is a separate Bun project; run `bun install` from `CI` when changing it.

## Local cross-posting

Bluesky text and image posts use the Bluesky API directly. The app password is used only
to create a session and is not saved; refreshable session tokens are stored in the
browser or Android app's local storage (not encrypted). X OAuth credentials and tokens
are also held locally. Posts are sent directly to the connected provider accounts.

X posting uses OAuth 2.0 Authorization Code with PKCE and a public client ID; no client
secret belongs in either app. Configure `VITE_X_CLIENT_ID`, the app-specific redirect
URI, and register `https://live.yup.io/oauth/twitter/callback` and
`yuplive://oauth/twitter` in the X developer app. The OAuth scopes needed for current
posting are `tweet.read`, `tweet.write`, `users.read`, `media.write`, and `offline.access`.
The app's Cloudflare Worker exposes only allowlisted X token, profile, media-upload,
revoke, and post endpoints to work around X API CORS; it does not persist tokens.

Refresh tokens for both providers are kept in local browser/WebView storage (not
encrypted. Feeds, profiles, rewards, wallet features, notifications, and the retired Yup
login/backend have been removed from the app.

## DEMOS

### YUP-Live WebApp

https://github.com/user-attachments/assets/186fd5e3-7acb-4ef4-b8b6-f58fe3386fa6


### YUP-Live Mobile

https://github.com/user-attachments/assets/1344d485-6807-4940-b9e9-7205ef2581d1
