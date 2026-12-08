# Ranpon

![Ranpon wallet and savings growth logo](./assets/branding/ranpon-logo.png)

**Bawat piso, may plano.**

Ranpon is an offline-first personal finance tracker for recording accounts and transactions in
Philippine pesos (PHP). The name combines **Ranuel + Ipon**. Developed by **Ranuel Glenn Viray**.
Financial records are stored locally on the device; there is no app backend, bank connection,
online sign-in, or analytics service configured.

The approved wallet-and-growth mark and brand assets are in [`assets/branding`](./assets/branding).
The app uses the name Ranpon while retaining the original Android package and local storage
identifiers so existing installations can receive a compatible update.

> **Beta:** Ranpon v1.1.0-beta.1 has passed physical Android testing. GitHub publication is pending
> repository access and release review.

## Features

- Home, Accounts, History, and Settings screens.
- Local accounts for banks, e-wallets, and physical cash, with Current and Savings classifications.
- Opening balances, additions, subtractions, and internal transfers with ledger-derived balances.
- Searchable transaction history, monthly summaries, transaction edits, and void history.
- Optional six-digit app PIN with retry delays, automatic locking, and SecureStore-backed verifier.
- Light, dark, and system appearance; balance masking and privacy controls.
- Passphrase-encrypted financial backups with validation and preview before restore.
- Plaintext CSV export, PIN-authorized data reset, and database integrity checks.

## Android APK download

The verified production APK and its SHA-256 checksum will be attached to the
[Ranpon v1.1.0-beta.1 GitHub Release](https://github.com/RanuelViray/FinancialTracker/releases/tag/v1.1.0-beta.1):
[download the APK](https://github.com/RanuelViray/FinancialTracker/releases/download/v1.1.0-beta.1/Ranpon-v1.1.0-beta.1.apk)
and [download its checksum](https://github.com/RanuelViray/FinancialTracker/releases/download/v1.1.0-beta.1/Ranpon-v1.1.0-beta.1.apk.sha256).
The release notes are in [RELEASE_NOTES_v1.1.0-beta.1.md](./RELEASE_NOTES_v1.1.0-beta.1.md).

Before installing an update, verify its release and signing continuity. Android may reject an APK
signed with a different key. Do not uninstall an existing installation to work around a signature
conflict until you have created and verified an encrypted backup; uninstalling can delete the only
local copy of your financial records.

### Maintainer APK build

Build the standalone Android APK with the existing EAS profile after checking the remote production
version code and release signing credentials:

```powershell
npx.cmd eas-cli@28.2.0 build --platform android --profile personal-release
```

This uploads the project to EAS and requires network access. The profile creates a standalone APK;
it does not require a Metro server or development client. Test the APK over the prior production app
before publishing it. Attach the tested binary and its SHA-256 checksum to the GitHub prerelease.

## Screenshots

No screenshots from a tested standalone Android release are included yet. Screenshots will be added
after they are captured from the actual application; mockups are not presented as product screens.

## Installation

1. Download `Ranpon-v1.1.0-beta.1.apk` and its `.sha256` file from the GitHub Release and verify the
   checksum before installing.
2. On Android, allow installation from the browser or file manager used to download the APK.
3. To update an existing FinancialTracker installation, install the APK over it. Do not uninstall
   the existing app or clear its data.
4. Open the APK and follow Android's installation prompts.
5. Launch Ranpon. New installations start with an empty database; upgrades retain local records.

New installations create an empty local database schema. They do not include personal financial
records or an enabled PIN. Existing device data is not bundled into public APKs.

## Development setup

Requirements: Node.js and npm. From the project root:

```powershell
npm.cmd ci
npx.cmd expo start
```

On macOS/Linux, use `npm ci` and `npx expo start`. Expo Go can run the JavaScript UI, but it does
not include the native QuickCrypto Nitro module; PIN verification falls back to slower JavaScript
derivation there. Use an Android development build to test native PIN performance:

```powershell
npx.cmd eas-cli@28.2.0 build --platform android --profile development
```

The development build requires Metro while running. The standalone APK does not.

Useful checks:

```powershell
npm.cmd test
npx.cmd tsc --noEmit
npx.cmd expo lint
npx.cmd expo install --check
npx.cmd expo-doctor
npx.cmd expo export --platform android
```

An Android JavaScript export is not a native build, signed APK, or device-installation test.

## Offline functionality

After installation, account management, financial entries, balance calculations, history,
preferences, and PIN verification work locally without Wi-Fi, mobile data, Expo Go, Metro, or a
connected computer. SQLite and SecureStore provide on-device persistence. Backup creation is local;
backup selection and CSV sharing use Android's document and sharing interfaces.

Downloading the application, installing updates, using Expo development tools, and building an APK
require network access. The Android package may declare the standard `INTERNET` permission through
Expo dependencies, but no Ranpon backend or online financial service is configured.

## Privacy and security

- Financial records and preferences are stored in the local SQLite database. **SQLite records are
  not encrypted at rest by this application.**
- The six-digit PIN is an app-level access gate, not device, bank, or database encryption. Only a
  derived verifier is stored through Expo SecureStore; the raw PIN is not persisted.
- Financial backup files are encrypted with a passphrase using PBKDF2-HMAC-SHA256 and AES-256-GCM.
  The passphrase is not stored or recoverable by the app. Keep it separate from the backup file.
- CSV exports are plaintext and can expose financial information to anyone who obtains the file.
- Android cloud Auto Backup is disabled. Some manufacturers may still support device-to-device
  transfer despite this setting. The current configuration does not disable iOS system backups.
- The application has no configured analytics, advertising, authentication server, or bank
  integration. This is not a security audit or a guarantee against compromised devices.
- A forgotten PIN cannot be reset through an authentication bypass. Keep a verified encrypted
  backup before changing devices or reinstalling.

## Known limitations and outstanding risks

- This is beta software. The v1.1.0-beta.1 production APK passed physical-device testing, including
  update and existing-record checks; users should still keep a verified encrypted backup.
- SQLite data is unencrypted at rest; the app PIN does not encrypt the database.
- Expo Go PIN verification is slower than the native QuickCrypto path in a development or standalone
  build.
- No genuine application screenshots are included. Capture them from the tested standalone app.
- Performance work includes paged History data and memoized grouping, plus Reanimated-driven
  interactions. No reproducible before-and-after benchmark is available, so no speed claim is made.
- The current Expo SDK 58 dependency tree has unresolved moderate npm audit advisories. As of
  2026-12-08, `npm audit` reported 22 moderate findings (20 production-tree and 2 development-only;
  no high or critical findings), involving transitive `glob` and `minimatch` dependencies:
  [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4),
  [GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c),
  [GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g),
  [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), and
  [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4). No forced fix was
  applied because the suggested remediation can require breaking or Expo-incompatible package
  changes. Re-run the audit before each release and review SDK-compatible updates.
- The root [LICENSE](./LICENSE) is the MIT license from the Expo starter template. It does not
  settle the license for Ranpon's source code or branding. The previous v1.0.0-beta.1 GitHub release
  described Ranpon as MIT-licensed, while this repository's current notice says that grant was not
  confirmed. Resolve this inconsistency before distributing source under a project license. No
  project license has been selected here. Third-party asset attribution is recorded in
  [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
- Git history contains identifying author metadata. Review and explicitly approve publishing that
  history, or prepare a clean public history, before pushing this repository.

## Technology

- Expo SDK 58, React Native, TypeScript, and Expo Router.
- Expo SQLite and SecureStore for local persistence and PIN-verifier storage.
- `react-native-quick-crypto` and Nitro Modules for native PBKDF2 in development and standalone
  builds.
- Expo Document Picker, FileSystem, Sharing, Screen Capture, and Splash Screen.
- EAS Build with remote app-version management and signing credentials.

## License

The checked-in root `LICENSE` currently carries Expo's MIT license text from the original starter
project. It has not been changed or reinterpreted as a license grant for Ranpon. Confirm the
project's ownership and intended license before making the repository public. Third-party notices
do not grant rights to Ranpon source code or branding. Historical release notes retain the original
FinancialTracker name where they document the earlier release state.
