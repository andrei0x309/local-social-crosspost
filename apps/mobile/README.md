# LocalCrosspost Mobile

Build a debug APK with `bun run build`, `bunx cap sync android`, then run
`.\gradlew.bat assembleDebug` from the `android` directory.

To enable Lens wallet connections, copy `.env.example` to `.env` and set
`VITE_WALLETCONNECT_PROJECT_ID` to your WalletConnect project ID before building.
