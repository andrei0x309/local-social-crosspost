# Privacy Policy

**Effective Date:** December 23, 2026

LocalCrosspost consists of two independent, open-source clients: a **self-hosted web application** and a **local-first Android application**. LocalCrosspost does not operate a central cloud backend, does not collect analytics or telemetry, and does not sell or share your personal data.

## 1. Self-Hosted Web App

When you deploy or use the self-hosted web app, all account and provider data is stored on the server infrastructure operated by the instance administrator:

- **Account Authentication:** User passwords are stored as salted `scrypt` hashes. Login sessions use opaque tokens stored as SHA-256 hashes in the database and delivered via `HttpOnly` cookies. Personal API tokens are also stored only as SHA-256 hashes.
- **Provider Credentials:** Bluesky app passwords and session tokens, Lens access and refresh tokens, Buffer API keys, official Threads access tokens, Mastodon access tokens, Farcaster tokens, and S3-compatible storage keys are encrypted at rest using **AES-256-GCM**.
  - *SQLite deployments* automatically generate and store an encryption key in the configured data directory.
  - *PostgreSQL deployments* require the operator to provide `APP_ENCRYPTION_KEY`.
- **Access & User Isolation:** Provider connections and cached channel metadata are isolated per user account. Public registration closes automatically after the initial administrator account is created.
- **Wallet Connections:** Lens and Farcaster wallet logins use your connected EVM wallet to sign authentication challenges. Wallet private keys never leave your wallet and are never transmitted to or stored by LocalCrosspost.

The server operator has administrative access to the server, database, and encryption key. Operators should enforce HTTPS, restrict server and backup access, and protect the encryption key.

## 2. Android App

The Android app operates locally on your device without requiring a LocalCrosspost account:

- **Encrypted On-Device Storage:** Provider credentials—including Bluesky app passwords, Lens sessions, Buffer API keys, Threads tokens, Mastodon tokens, Farcaster tokens, S3-compatible storage credentials, and WalletConnect session data—are stored in encrypted device storage backed by **Android Keystore**.
- **No Cloud Backups:** Encrypted credential storage (`cap_sec.xml`) is explicitly excluded from Android Auto Backup and device-to-device transfers. Reinstalling the app or switching devices requires reconnecting your accounts.
- **App Preferences:** Non-sensitive UI preferences (such as theme selection, platform selection memory, and connection card order) are stored in local app preferences on the device.
- **Background Token Refresh:** Android schedules a periodic background task (via WorkManager) to refresh active Lens and direct Threads credentials directly with their respective providers when the device is connected to the internet.
- **Self-Hosted Import (Optional):** If you choose to import connections from your own self-hosted LocalCrosspost server, your device connects directly to your server URL over HTTPS using your instance credentials to copy your saved connections into Android Keystore storage.
- **Advertising & Analytics:** The Android app removes the Android Advertising ID (`AD_ID`) permission and contains no third-party analytics, crash-reporting SDKs, or advertisements.

Anyone with unlocked physical access to your device or browser profile may be able to use connected accounts within the app. Use a trusted device and disconnect accounts before sharing or disposing of the device.

## 3. Data Sent to Third-Party Providers

When you connect an account or publish a post, LocalCrosspost communicates directly with the selected third-party services to transmit your post text, media attachments, and authentication tokens:

- **Bluesky (`bsky.social`):** Receives authentication requests, uploaded images, and post records.
- **Lens (`lens.xyz` & Grove Storage):** Receives wallet authentication challenges, post text, media, and metadata JSON. Published Lens posts and Signless setup transactions are recorded publicly on Lens Chain.
- **Buffer (`buffer.com`):** When using Buffer for X or Threads, Buffer receives your API key, channel queries, uploaded media files, and post content to publish to your selected channel.
- **Threads (`threads.com`):** When using the official Threads API, Meta receives your tester access token, token refresh requests, post text, and temporary media URLs.
- **Mastodon:** Your chosen Mastodon instance receives OAuth/token verification requests, uploaded media attachments, and status posts.
- **Farcaster (`farcaster.xyz` & media upload hosts):** Receives token/wallet authentication requests, uploaded images or videos, and cast content.
- **Temporary Object Storage (S3, Cloudflare R2, Tigris, or Oracle Cloud OCI):** If you configure temporary storage for official Threads API media posts, media files are uploaded to your bucket under the `localcrosspost/` prefix and shared with Threads via time-limited (24-hour) signed URLs. LocalCrosspost deletes temporary files after successful publication, though you should configure a bucket lifecycle rule (e.g., 7-day expiration) to remove files if a post is interrupted.
- **WalletConnect (Reown):** Used when connecting an external mobile wallet for Lens or Farcaster authentication; WalletConnect relays encrypted pairing messages between your wallet and the app.

Each third-party service processes your content and credentials under its own privacy policy and terms of service. LocalCrosspost does not control their data retention or moderation practices.

## 4. Data Deletion

- **Android App:** You can disconnect individual accounts at any time in the **Connections** tab to immediately delete their credentials from Android Keystore storage, or clear the app's data / uninstall the app to erase all stored data.
- **Self-Hosted Web App:** You can disconnect individual providers or revoke API tokens at any time from the web interface, which deletes those records from the server database.

## 5. Changes and Contact

This Privacy Policy may be updated as LocalCrosspost evolves. For questions or privacy inquiries, please contact the maintainer through the official project repository.
