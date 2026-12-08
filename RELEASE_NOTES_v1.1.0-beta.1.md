# Ranpon v1.1.0-beta.1

**Bawat piso, may plano.**

Ranpon is the official rebrand of FinancialTracker. It remains an offline-first personal finance
tracker for Philippine pesos, with financial records stored locally on the device.

## Downloads

- [Ranpon-v1.1.0-beta.1.apk](https://github.com/RanuelViray/FinancialTracker/releases/download/v1.1.0-beta.1/Ranpon-v1.1.0-beta.1.apk)
- [SHA-256 checksum](https://github.com/RanuelViray/FinancialTracker/releases/download/v1.1.0-beta.1/Ranpon-v1.1.0-beta.1.apk.sha256)

## What's included

- Official Ranpon name, launcher artwork, adaptive and monochrome icons, and native splash screen.
- Redesigned Home dashboard and Accounts interface.
- Redesigned Add, Subtract, Transfer, and Edit Transaction forms, including a more accessible
  amount-entry control.
- Improved monthly History and transaction browsing; refined Settings and Privacy controls.
- Improved screen responsiveness, accessibility labels, text scaling support, and dark mode.
- Performance work includes paged History data, memoized date grouping, and Reanimated-driven
  touch and brand animations. No repeatable before-and-after benchmark is available, so no speed
  claim is made.
- Existing records remain on the same production package, SQLite database path, and SecureStore
  PIN identifiers. The database schema and encrypted backup format were not changed in this release.

## Performance

No repeatable before-and-after device measurements are available for this release. These notes make
no quantitative performance claim.

## Privacy and security

- Financial records are stored in local SQLite and are **not encrypted at rest by the application**.
- The optional six-digit PIN is an app access gate. A derived verifier is stored through SecureStore;
  the PIN does not encrypt SQLite data.
- Encrypted backups use a separate passphrase with PBKDF2-HMAC-SHA256 and AES-256-GCM. CSV exports
  are plaintext. Keep backup files and passphrases separate.
- No cloud sync, bank connection, online sign-in, or analytics service is configured.
- This beta has not received an independent security audit. npm reports unresolved moderate
  dependency advisories; see the README for the current audit summary.

## Compatibility and testing

The production APK uses package `com.ranuelglennviray.FinancialTracker`, Android `versionCode` 3,
and the same signing certificate as the previous version (code 2). The user confirmed physical
installation over the existing app, preservation of financial records, and offline functionality.
Automated database and backup compatibility tests also passed.

The tested artifact is `Ranpon-v1.1.0-beta.1.apk` (148,961,553 bytes), SHA-256
`4A98ABE7142F720827C0C258CED155B83AF0B592166D87C90004D4E87E2AF303`. Publish the APK and
`Ranpon-v1.1.0-beta.1.apk.sha256` together.

## Known limitations

- SQLite records are not encrypted at rest by this app.
- A forgotten PIN cannot be bypassed or reset in-app; keep a verified encrypted backup.
- Performance work is described above; no quantitative improvement has been measured.
- The project license for Ranpon source code and branding has not been confirmed. The root MIT
  license is inherited from the Expo starter. The prior GitHub release says MIT, but that grant is
  not confirmed in the current project documentation. Do not interpret the root file as an approved
  license grant for Ranpon.
