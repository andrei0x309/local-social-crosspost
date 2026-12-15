# Privacy Policy

LocalCrosspost has two clients. The self-hosted web app stores account and provider
data on the server you operate. The Android app keeps its provider connections on the
device.

## Self-hosted web app

- User passwords are stored as scrypt hashes. Login sessions are opaque, stored as
  hashes in the database, and sent in an HttpOnly cookie.
- Bluesky app passwords and session tokens, Lens access and refresh tokens, and
  Buffer API keys are encrypted at rest with AES-256-GCM. SQLite deployments generate
  an encryption key in the configured data directory. PostgreSQL deployments require
  the operator to provide `APP_ENCRYPTION_KEY`.
- Provider connections and cached Buffer channel information are associated with the
  signed-in user. Public signup closes after the first administrator account is
  created; administrators can create additional accounts.
- Lens wallet authentication and Signless setup use the connected wallet. The Lens
  session is transferred to the server after setup and removed from browser storage
  when the server confirms it was saved. Wallet private keys are never sent to or
  stored by LocalCrosspost.

The server operator can access the database, application files, and encryption key.
Use HTTPS, restrict access to the server and its backups, and keep the encryption key
secret. Losing or rotating the key without first reconnecting providers makes saved
provider credentials unreadable.

## Android app

Android stores provider connections on the device. Bluesky app passwords and Buffer
API keys are kept in local app storage, which is not encrypted by LocalCrosspost.
Android uses Capacitor's native HTTPS client for Buffer requests. Lens wallet keys
remain in the wallet; WalletConnect may process connection data when used.

Anyone with access to an unlocked device or browser profile may be able to access
locally stored data. Use a device you trust and disconnect accounts before sharing it.

## Information sent to providers

When you publish, the post content and attachments are sent to the selected provider.
Bluesky posts and media are sent to Bluesky. Lens posts and metadata are sent to Lens
services and Grove storage; Lens posts and blockchain transactions are public. X
posts and uploaded media are sent through the Buffer API to your selected X channel.
WalletConnect also processes connection data when you use it.

Those providers process information under their own privacy policies and terms.
LocalCrosspost does not control their services or retention practices. Review their
policies before connecting an account or publishing.

## Changes and contact

This policy may be updated as LocalCrosspost changes. For questions about this
policy, contact the project maintainer through the repository.
