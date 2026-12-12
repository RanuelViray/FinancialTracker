# Virave v1.2.0-beta.1

**Status:** Public beta pre-release. The production APK passed physical-device testing.

Virave is the official rebrand of Ranpon. This beta keeps the existing production Android package,
SQLite database path, SecureStore identifiers, and encrypted backup format to support in-place
updates from compatible Ranpon and FinancialTracker installations.

## Release highlights

- Added independent Current Funds, Savings, and Physical Cash classifications. Current Funds and
  Savings are available for supported bank and e-wallet accounts; Physical Cash is classified
  automatically. Dashboard totals count each classification once.
- Added typed `DELETE` confirmation for account deletion, with optional PIN authorization when PIN
  protection is enabled.
- Account deletion is a soft deletion. Deleted accounts leave active lists, selectors, and totals;
  historical transactions, opening balances, revisions, and internal transfers remain preserved.
  Monthly history explains how deleted-account balances affect preserved closing balances.
- Rebranded the main Home, Accounts, History, and Settings headers with the Virave wallet mark and
  two-tone wordmark. Updated the PIN Lock screen logo, Signature Flow opening animation, Android
  launcher/adaptive/monochrome icons, and native splash screen.
- Existing local financial records, PIN authentication, encrypted backup restore, and core offline
  use are retained. Core account, transaction, history, PIN, and backup features do not require
  Metro, Expo Go, or an internet connection after installation.

## Android candidate

- Version: `1.2.0` (`v1.2.0-beta.1`)
- Version code: `4`
- Package: `com.ranuelglennviray.FinancialTracker`
- EAS profile: `personal-release` (standalone APK; development client disabled)
- EAS status: `FINISHED`
- Build ID: `e3d404eb-047e-4669-8f61-3798ad30072e`
- GitHub release: https://github.com/RanuelViray/FinancialTracker/releases/tag/v1.2.0-beta.1
- Direct APK download: https://github.com/RanuelViray/FinancialTracker/releases/download/v1.2.0-beta.1/Virave-v1.2.0-beta.1.apk
- SHA-256 download: https://github.com/RanuelViray/FinancialTracker/releases/download/v1.2.0-beta.1/Virave-v1.2.0-beta.1.apk.sha256
- Original EAS artifact: https://expo.dev/artifacts/eas/IkIwyz6KVcnbf2lO5N4PUXNoNS1-NS3dfskBTv2HGl4.apk
- Suggested filename: `Virave-v1.2.0-beta.1.apk`
- APK size: `149,024,341` bytes (`142.12 MiB`)
- SHA-256: `973F400B6C2FC0E42AA9D7A7DDDFBEAA74C4017F8E829EB51D06764C3A5ECCEA`
- Signing certificate SHA-256: `DF0735EF4F755EC509610B3FF8AA2586C62E0A5FC1F3DD10D9A2A2D5235D64F6`.
  The certificate was extracted from the v1.2.0 artifact and the prior Ranpon v1.1.0 production APK;
  both fingerprints match exactly, confirming Android update signing compatibility.

The preceding public release was Ranpon v1.1.0-beta.1. The official GitHub APK and checksum assets
are the durable download source; the original EAS artifact is scheduled to expire on 2026-12-26.

## Data migration and compatibility

The database migration adds the account soft-deletion marker and preserves existing ledger rows.
Regression tests cover the deletion and financial-summary behavior. Encrypted backup compatibility
tests cover the supported prior database backup formats. SQLite data itself is not encrypted at
rest; the app PIN is an access gate and does not encrypt the database. Keep an independently verified
encrypted backup before installing any update.

## Validation

- TypeScript: passed (`npx tsc --noEmit`).
- ESLint: passed (`npx expo lint`).
- Jest: passed, 144 tests across 29 suites.
- Expo dependency compatibility: passed (`npx expo install --check`).
- Expo Doctor: passed, 20/20 checks.
- Android JavaScript export: passed; Android bundle generated at approximately 5.1 MB.
- Git diff validation: passed (`git diff --check`); only line-ending notices were reported.
- Production APK: EAS `FINISHED`; standalone APK artifact downloaded and verified. Its internal
  signing certificate matches the previous Ranpon APK exactly. The profile disables the development
  client and builds a production JavaScript bundle; Metro and Expo Go are not required.
- Dependency audit: 22 moderate findings, no high or critical findings. Advisory details and the
  security limitation are recorded in README.md. No potentially breaking blanket dependency
  overrides were applied.

## Known limitations

- This is beta software. The production APK passed physical-device update and data-retention checks.
- SQLite records are not encrypted at rest. Plaintext CSV exports can expose financial data.
- The current dependency audit reports unresolved moderate `glob` and `minimatch` advisories across
  Expo fingerprinting and test tooling; available automatic fixes require major dependency changes.
- No new Git tag, public release, merge, or push is part of this candidate preparation.
