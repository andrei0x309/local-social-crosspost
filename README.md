# LocalCrosspost

LocalCrosspost is a local-first cross-posting app for web and Android. Provider
credentials and sessions stay on the device; posts are sent directly to providers.

## Workspaces

- `apps/web` - Vue web app, deployed at [crosspost.pages.dev](https://crosspost.pages.dev/)
- `apps/mobile` - Ionic Vue Android app
- `packages/shared` - provider clients and shared types
- `packages/components` and `packages/icons` - shared UI

## Development

Install dependencies with Bun from the repository root using `bun install`. Run the
web app with `bun run dev`, build it with `bun run build`, or build all workspaces
with `bun run build:all`.

Lens publishing uses Lens Chain and an external wallet. For WalletConnect (needed by
the Android app and browsers without an injected wallet), create a WalletConnect
project and set `VITE_WALLETCONNECT_PROJECT_ID` in the relevant app's `.env` file.
The project ID is public client configuration; wallet keys stay in the wallet and
transactions are signed on-device.

Build an Android debug APK from `apps/mobile`:

```powershell
bun run build
bunx cap sync android
cd android
.\gradlew.bat assembleDebug
```

The APK is written to
`apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`. Android targets API
37 and requires Android SDK 37 and Java 21.
