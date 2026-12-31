# Changelog

## v2.0.1 (build 70) - 2026-12-31

### Highlights
- **Independent Local-First Architecture:** Rebuilt LocalCrosspost as a standalone cross-posting app for Bluesky, Mastodon, X (via Buffer), Threads, Farcaster, and Lens—with no central backend dependency.
- **On-Device Encryption:** All provider tokens, app passwords, and keys are encrypted locally via Android Keystore and excluded from cloud backups.
- **Self-Hosted Sync:** Added HTTPS import from self-hosted LocalCrosspost instances, remembering your instance URL and username for quick re-syncs.
- **Per-Platform Composer & Retries:** Customize post copy and media independently per network, with live per-platform delivery status and failed-only retries.
- **Android Share Target:** Share links directly from any Android app into the LocalCrosspost composer across all connected platforms.

### Fixes & Improvements
- Moved Farcaster video uploads off the Android UI/bridge thread to prevent stalls on larger files.
- Updated system status bar theming for Android 15+ edge-to-edge compatibility.
- Disabled cleartext HTTP traffic (`usesCleartextTraffic="false"`) and refreshed the Android launcher icon.
- Removed legacy Yup assets and unused scaffolding to reduce APK size.
