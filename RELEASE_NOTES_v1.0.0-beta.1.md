# FinancialTracker v1.0.0-beta.1

**Status:** prerelease notes prepared; no APK has been built or attached yet.

## Highlights

- Offline-first account and transaction tracking in Philippine pesos.
- Local accounts for banks, e-wallets, and physical cash; Current and Savings classifications.
- Opening balances, add/subtract entries, internal transfers, and automatically calculated
  balances.
- Monthly summaries and searchable transaction history with edit/void history.
- Optional six-digit PIN protection, automatic locking, retry delays, and privacy controls.
- Passphrase-encrypted backup and restore, plaintext CSV export, and database integrity checks.
- Light, dark, and system appearance options.

## Privacy and security

Financial data stays in the app's local SQLite database and is not encrypted at rest by this
application. The app PIN is an access gate, not database encryption. Encrypted backup files use a
separate passphrase; CSV exports are plaintext. No backend, bank integration, or online sign-in is
configured.

## Known limitations

- This is beta software; verify the signed APK and test it on a physical Android device before
  relying on it.
- Expo Go uses a slower JavaScript PIN-derivation fallback because it does not include the native
  QuickCrypto Nitro module.
- A forgotten PIN cannot be bypassed or reset in-app. Preserve a verified encrypted backup.
- No APK asset or genuine application screenshots are included in this draft.
- `npm audit` reported unresolved moderate transitive `glob`/`minimatch` advisories as of
  2026-12-07. See the README for severity counts and remediation context.
- The repository's root MIT license is inherited from Expo and has not been confirmed as the
  FinancialTracker project license.

## Release checklist

- Build the APK with the `personal-release` EAS profile; confirm the displayed app version and
  Android version code against the `v1.0.0-beta.1` tag before publishing.
- Test install, update/signing continuity, PIN setup/unlock, local persistence, backup/restore, and
  offline use on a physical Android device.
- Attach the tested APK and its SHA-256 checksum to the GitHub prerelease.
