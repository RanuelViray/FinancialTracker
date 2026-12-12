# Virave â€” Cross-Platform Security and Backup Audit

**Phase:** iOS-04
**Application:** Virave v1.2.0-beta.1 source, Expo SDK 58
**Audited branch:** `feature/ios-support`
**Assessment date:** 12 December 2026 (Asia/Manila)

## Executive summary

The current shared financial-data and encrypted-backup services pass deterministic portability tests on the Windows host. The expanded tests restore a synthetic Android/iOS-neutral backup through the same JavaScript and SQLite service path, preserving identifiers, account classifications, transaction links, revisions, archived and soft-deleted history, and integer-centavo totals. Restore validation happens before replacement; a failed database transaction rolls back and preserves the previous data.

The encrypted format remains `financialtracker-encrypted-backup` v1: PBKDF2-HMAC-SHA256 with 600,000 iterations and a 16-byte salt derives a 256-bit key; AES-256-GCM uses a random nonce, authenticated metadata, and a 16-byte authentication tag. Current database version is 6. Parsers accept database versions 4, 5, and 6; a synthetic v4 FinancialTracker fixture was tested. Real user-generated FinancialTracker and Ranpon files were not supplied, and no native iOS AES-GCM, Keychain, or device test was performed.

**Historical finding, superseded by Phase iOS-04.1:** the audited Phase iOS-04 source treated a missing SecureStore credential as intentional no-PIN mode. Phase iOS-04.1 adds a separate persisted PIN-state marker and a fail-closed recovery decision for an existing database with missing/ambiguous state. The published `v1.2.0-beta.1` tag remains unchanged and retains the historical behavior; the new source has not been released.

**Release assessment:** Android remains regression-ready at source/JavaScript level. iOS is not ready for external testing or release: native module compilation and lifecycle/security checks remain open. The locally audited tree includes earlier iOS-02/iOS-03 changes; this phase added only tests and audit documentation, with no production dependency, financial-service, Android identity, or signing changes.

## Scope and evidence

Reviewed startup/PIN bootstrap, PIN derivation and storage, lifecycle preference provider, privacy service, database file check, financial snapshot validation, encrypted backup and restore, account and transaction repositories, monthly summary calculations, CSV generation, settings file flows, and existing tests. The compatibility details also refer to [VIRAVE_IOS_COMPATIBILITY_AUDIT.md](VIRAVE_IOS_COMPATIBILITY_AUDIT.md).

Expo API claims were checked against the versioned [Expo SDK 58 Crypto](https://docs.expo.dev/versions/v58.0.0/sdk/crypto/), [SecureStore](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/), [ScreenCapture](https://docs.expo.dev/versions/v58.0.0/sdk/screen-capture/), and [SQLite](https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/) documentation. Expo documents the AES combined value as IV, ciphertext, then tag; its iOS SecureStore implementation uses Keychain and may survive uninstall/reinstall with the same bundle ID; and its SDK 58 screen-capture API documents capture prevention on iOS 13+ for screenshots and iOS 11+ for recordings. These are documented API behaviors, not results from a Virave native binary.

The host test database is a Node SQLite test double. The cryptographic Jest double uses Node AES-GCM, while the serialized wire order now matches the Expo SDK 58 combined representation. This validates application serialization and parsing logic but cannot verify native Expo Crypto, Keychain, iOS filesystem attributes, or OS capture behavior.

## Security architecture and threat model

### Assets and boundaries

| Asset | Current control | Boundary / residual exposure |
|---|---|---|
| PIN verifier and retry state | JSON verifier record in Expo SecureStore; 16-byte random salt; PBKDF2-HMAC-SHA256, 600,000 iterations, 32-byte result; failed attempts and retry time stored with credential | Protects the application gate. It does not encrypt the SQLite file. Native QuickCrypto/Nitro and JS fallback parity are not device-tested. |
| Financial database | Expo SQLite `financialtracker.db`, initialized before normal app screens after bootstrap authorization | Plain SQLite, not SQLCipher. Phase iOS-05 configures the default `NSFileProtectionCompleteUntilFirstUserAuthentication` entitlement and leaves system backup enabled; actual file attributes/restore are still device-unverified. A filesystem/device compromise can bypass the React Native PIN screen. |
| Exported backup | User-chosen passphrase, PBKDF2-HMAC-SHA256, AES-256-GCM, authenticated envelope fields | Safe storage depends on passphrase strength and user handling. The passphrase is not included in the file. |
| CSV export | CSV quoting and spreadsheet formula neutralization | CSV is plaintext and may contain personal financial data. Anyone with access to the exported file can read it. |
| App previews and capture | Existing app lifecycle cover; Expo ScreenCapture preference; SDK 58 iOS app-switcher privacy API | Native lifecycle timing, app interruption, capture protection and recordings need testing on supported iOS hardware and OS versions. |

Threats considered include casual access to an unattended phone, shoulder-surfing and captured app previews, malformed or malicious backup files, a wrong backup passphrase, tampered ciphertext, interrupted restore, app reinstall/update, loss or unavailability of credentials, and unauthorized inspection of exported files. Rooted/jailbroken devices, external cameras, operating-system compromise, coercion, and recovery of a forgotten backup passphrase are not mitigated by the current application layer.

### PIN authentication and startup

- The PIN is exactly six decimal digits. The PIN itself is not persisted; a salted PBKDF2-HMAC-SHA256 verifier is stored in SecureStore.
- After five failed checks, retries are delayed exponentially from 30 seconds, capped at 30 minutes. Verification/storage calls use a 15-second deadline. The verifier comparison uses a fixed-length XOR mismatch loop.
- `getPinStatus()` checks SecureStore availability and reads v2 then legacy v1. Storage errors, malformed credential values, or timeouts raise an error and the startup screen remains blocked. A successful legacy verification migrates to v2.
- With a valid configured credential, the root bootstrap renders only startup, recovery, or PIN UI until successful verification. SQLite/app preferences and financial screens mount after that gate.
- In the Phase iOS-04 source, a missing credential entered no-PIN mode. Phase iOS-04.1 now requires an explicit `disabled` marker for no-PIN mode; existing DB plus missing marker/credential enters recovery. Legacy installations with no marker can therefore require backup restoration or explicit reset after upgrading.
- PIN authentication is an app-level screen gate. It does not protect plaintext SQLite against device extraction, forensic access, a compromised process, or a platform backup containing app data.
- Native QuickCrypto is loaded through Nitro when the native `Pbkdf2` binding exists; `@noble/hashes` supplies a JS PBKDF2 fallback. Both target the same PBKDF2-HMAC-SHA256 parameters. The test suite does not compile the Nitro binding on iOS or prove output parity on iPhone hardware.

## Keychain lifecycle findings

Virave retains versioned SecureStore keys, with production/development key namespaces isolated by app variant. iOS writes set `keychainAccessible: WHEN_UNLOCKED`; the verifier is unavailable while the device remains locked. Expo documents Keychain persistence across reinstall when the same bundle identifier is reused, while Android SecureStore values are removed on uninstall because the Keystore key is removed. Expo further documents that `WHEN_UNLOCKED` entries can migrate during device restore; a `THIS_DEVICE_ONLY` accessibility variant does not migrate, but changing to it would need a compatibility decision and migration plan.

| Scenario | Observed code behavior | Assessment |
|---|---|---|
| Fresh install, no credential | Opens in no-PIN mode | Expected for optional PIN. No prior data should exist, but this is not distinguishable from the missing-credential case below. |
| Existing install update, credential present | Existing v1/v2 credential is read; verification gates app | Expected. SecureStore keys and Android identifiers are preserved. |
| iOS reinstall, same bundle ID, Keychain item survives, DB absent | Orphan check offers a dedicated gate; credential reset requires exact `RESET`; Keychain entries are deleted and read-back verified before continuing | Guarded recovery path. Must still be tested after real uninstall/reinstall. |
| Existing iOS database, credential missing | **Historical Phase iOS-04:** SecureStore returned null and startup treated PIN as unconfigured. **Current Phase iOS-04.1:** missing/ambiguous marker or verifier enters guarded recovery. | The published Android tag retains the historical behavior. Legacy iOS installs without a marker may need backup restore or explicit reset. |
| Credential exists, database file missing | Requires explicit recovery gate before resetting | Recoverable with user intent, but any data not backed up is not restored by deleting the credential. |
| Credential retrieval fails, SecureStore unavailable or value malformed | Startup error / remains blocked | Fail-closed behavior. User intervention/retry is required. |
| Initialization interrupted | No financial screen renders until secure-status check and SQLite startup gates settle; app lifecycle then applies lock/cover | Source-level path reviewed; force-stop/relaunch and crash timing remain native tests. |

The iOS database-file detector recognizes the database and SQLite sidecars before offering orphan recovery. It deliberately refuses to reset when records are present. Do not use the recovery gate as a general missing-Keychain recovery route; it is scoped to Keychain-present/database-absent.

## Application privacy and lifecycle

- If `backgroundPrivacy` is enabled, the provider immediately schedules a React privacy cover on transition out of active state. On iOS it also calls Expo's native app-switcher protection overlay (`enableAppSwitcherProtectionAsync`) and removes it when disabled. This native overlay is intended to cover app-switcher snapshots and interruptions.
- The lock timeout is checked when the app returns active. `IMMEDIATELY` locks when the PIN is enabled; configured delays lock after elapsed background time. The app retains the preference-controlled background cover separately from PIN lock state.
- If `screenCaptureProtection` is enabled, the provider calls `preventScreenCaptureAsync`; the documented Expo SDK 58 behavior is to prevent screenshots and recordings on iOS 13+ screenshots and iOS 11+ recordings, and supported Android APIs use Android-specific enforcement. An iOS screenshot listener can detect a screenshot while the app is foregrounded, but event notification is not equivalent to preventing every capture path.
- The application also keeps Android's existing recent-app/screen-capture behavior. No change to Android flags or production identifiers was made in this phase.
- React state updates and the native protection API are asynchronous. Lifecycle races around rapid app switching, incoming calls, Siri/Control Center, background/resume, disabled preference transitions, and cold launch are untested on device. The user should not be promised a universal capture guarantee. Screen capture cannot prevent an external camera photograph or OS/device compromise.
- `hideBalances` affects visual presentation and accessibility summaries, not underlying storage. PIN digits and financial balances are not intentionally included in sensitive diagnostic logging. The only reviewed startup warning is guarded to development builds; the PIN performance telemetry records timing stages, not PIN contents.

## Encrypted backup compatibility

### Wire format

| Field | Value / validation |
|---|---|
| Format identifier | `financialtracker-encrypted-backup` |
| Envelope format version | 1 |
| Supported database versions | 4, 5, and current version 6 |
| KDF | PBKDF2-HMAC-SHA256, 600,000 iterations, random 16-byte salt, 32-byte derived key |
| Cipher | AES-256-GCM, random 12-byte nonce, 16-byte authentication tag |
| Expo combined bytes | IV + ciphertext + authentication tag, base64 encoded |
| Authenticated additional data | Format name, format version, KDF, iteration count, cipher and database version, delimited in a deterministic string |
| Payload | JSON timestamp and snapshot; accounts, transactions, revisions, and allowlisted appearance/privacy preferences |
| Size/password bounds | 50 MiB serialized cap; passphrase length 12â€“128 characters |

The SDK 58 Crypto documentation says combined AES-sealed bytes contain IV, ciphertext, then tag. The legacy synthetic fixture in the test suite had instead reflected the previous mock's `IV | tag | ciphertext` order. That fixture was corrected to Expo's documented order and the Jest double was fixed; this changes test evidence/fixture bytes only, not backup production format or code. The corrected v4 fixture decrypts and restores successfully using Node AES-256-GCM and the same AAD/password parameters.

### Legacy application compatibility

- The current parser accepts schema versions 4 and 5 and the current 6. `deleted_at` is optional in v4/v5 and normalizes to null when restoring older snapshots.
- The branded format name remains `financialtracker-encrypted-backup`, consistent with FinancialTracker/Ranpon lineage and release notes. Account identifiers, account type/classification, transaction identifiers and relationships, revision history, archive flags, soft deletion, and selected preferences serialize in the same snapshot schema.
- Physical Cash is represented in storage as `classification: CURRENT`; account mapping reports it as Physical Cash. Restore normalizes the persisted form, preserving current app behavior.
- Real historical backup files were not provided. Compatibility with earlier app code is inferred from the retained format/parser and the synthetic v4 fixture, not verified by importing actual Ranpon or prior-release files. No v5 fixture was available.

### Validation and restore safety

`inspectEncryptedFinancialBackup()` checks the envelope before decrypting, validates the authenticated metadata, parses UTF-8/JSON, checks account/transaction/revision/preference fields and relationships, and verifies ledger histories using integer `BigInt` centavos. It rejects duplicate IDs, missing openings, invalid account references, invalid categories/types, unsafe/negative historical balances, bad archive state and inconsistent revision snapshots. GCM authentication rejects a wrong passphrase or any ciphertext/tag modification.

`restoreFinancialData()` validates again before starting a serialized database transaction. It replaces the financial tables, restores mutation guards, rereads and revalidates data, then checks SQLite integrity and foreign keys before commit. Tests cover a database trigger failure and assert prior records plus guards remain intact. A restore run twice produces one copy of each source identifier, not duplicated transactions.

The app presents a preview/destructive confirmation before restore, checks file size, requires the backup passphrase, and when PIN is enabled requires app PIN authorization. SQLite constraints and validationâ€”not platform originâ€”determine whether a snapshot is accepted.

### Synthetic portability result

The test creates a deterministic synthetic source database, encrypts it, inspects it, restores it twice into a second database, and checks the shared app services. It represents Androidâ†’iOS and iOSâ†’Android shared-format compatibility at the JS/data layer; it does not create or restore a native device backup.

| Check | Expected / observed |
|---|---|
| Current Bank account | Current classification preserved; opening 100,000 cents + Add 10,000 âˆ’ transfer 5,000 = 105,000 |
| Savings E-Wallet | Savings classification and transfer link preserved; 50,000 opening âˆ’ 2,500 + 5,000 = 52,500 |
| Physical Cash | Physical Cash type round-trips through persisted `CURRENT`; 2,000 remains in its separate summary bucket |
| Internal transfer | Source/destination IDs and 5,000 cents preserved; transfers counted separately from income/expense |
| Archived account | Opening and zeroing withdrawal history retained; archived account excluded from active totals |
| Soft-deleted account | Account and ledger retained; excluded from active totals |
| Voided transaction | Preserved in backup; excluded from balance and monthly income totals |
| Revision | Edit revision and transaction relationship preserved |
| Active totals | Current 105,000 + Savings 52,500 + Physical Cash 2,000 = Total 159,500 cents |
| January 2024 history | Opening 0; additions 10,500; deductions 3,500; introduced openings 156,000; internal transfers 5,000; net movement 7,000; closing 163,000 cents |
| Restore twice | Exactly five accounts, eleven transactions, and one revision; no duplicate source rows |

All monetary values above are integer centavos. The monthly report intentionally includes full account ledger history, including archived/deleted account balances, whereas the active home summary excludes archived/deleted accounts. Both calculation semantics are preserved and tested.

## Local files, exports, and logs

- Expo SQLite supports iOS and Android. The production database uses the default iOS `Documents/SQLite` directory and is not SQLCipher-encrypted. Phase iOS-05 sets a default-data-protection entitlement and explicitly keeps this directory eligible for system backups (no `NSURLIsExcludedFromBackupKey` exclusion). Exact iOS directory attributes, OS backup restoration, and Keychain matching still need a native build/device.
- A created encrypted backup is serialized in memory and written temporarily under `expo-file-system` cache; the share flow removes that temporary file in cleanup. DocumentPicker copies the selected item to app cache, reads it, then attempts to delete the local copy. Picker cancellation returns without reading/restoring. Provider-specific references and cleanup failure behavior need iOS Files/iCloud Drive/device validation.
- Encrypted backup remains user-controlled manual transfer. No account, cloud sync, or mandatory remote service is introduced. iCloud Drive may be used by the person to manually move a file through the Files UI; the app itself does not sync it.
- CSV files are intentionally unencrypted, and formula-like text is neutralized for spreadsheet import. Users should treat the export and receiving share destination as plaintext sensitive data.
- There is no app-side PIN, backup passphrase, database row, or export content in the reviewed production logs. Test fixtures use synthetic values only.

## Dependency security review

Current network-backed commands: `npm audit --json` returned **22 moderate, 0 high, 0 critical**. `npm audit --omit=dev --json` returned **20 moderate, 0 high, 0 critical**. No `npm audit fix` was run and no dependency was upgraded. The omit-dev report still includes Expo fingerprint/CLI and Jest-related nodes in npm's resolved graph; it must not be interpreted as proof that 20 vulnerable packages ship in the app runtime bundle. Conversely, direct Expo dependency advisory presence means the installed build/tooling graph still merits review.

The reviewed advisories concern glob and minimatch pattern matching / traversal behavior. The report lists the dependency graph and direct `expo` / `jest` / `jest-expo` effects; app feature source does not import these matcher or test-runner modules. They are chiefly CLI, fingerprinting, test, or build-tool paths. An SBOM or resolved production bundle/native artifact was not generated, so strict production-runtime reachability is unverified. No high/critical advisory was reported. Advisories include [glob cancellation traversal](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4), [minimatch globparts denial of service](https://github.com/advisories/GHSA-g3hv-75wg-m249), and [minimatch escape output matching](https://github.com/advisories/GHSA-c859-jr93-m5j4); they were published/updated in 2026. Fix proposals from npm point across Expo/Jest compatibility ranges and were not applied blindly.

Native risk is separate from npm's advisory count: `react-native-quick-crypto` and Nitro have not been compiled with the iOS toolchain; CocoaPods linkage, native crypto behavior, and deployment target remain unverified. Expo Doctor and SDK dependency compatibility checks pass, which does not prove native cryptographic correctness.

## Risk classifications

| Risk | Rating | Finding / action |
|---|---:|---|
| Missing PIN credential with existing DB | **High; remediated in current source** | Phase iOS-04.1 adds a PIN-state marker and fail-closed backup/reset recovery. Legacy installs without a marker may require recovery. The published Android tag is unchanged and remains affected. |
| Plaintext SQLite / iOS file protection | **High** | Phase iOS-05 configures the first-unlock file-protection class and keeps OS backup enabled. Exact SQLite/sidecar attributes and restore are unverified; database is not SQLCipher-encrypted. |
| Native QuickCrypto/Nitro parity | **High** | iOS native code is not built; verify PBKDF2 output against noble for a fixed synthetic vector and confirm runtime binding on real native build. |
| Keychain reinstall/restore behavior | **High** | Expo documents persistence across same-ID reinstall and unlocked-device availability. Orphaned-key path exists, but test lifecycle and decide device migration accessibility. |
| Native privacy/capture timing | **High** | SDK 58 documents iOS protection APIs; Virave has not exercised screenshots, recordings, app-switcher snapshots, interruptions or rapid background transitions on device. |
| Actual FinancialTracker/Ranpon backup corpus | **Medium** | v4 synthetic fixture passes; v5 and genuine release-created backups were not supplied. Test a non-sensitive real legacy sample before release. |
| Backup password recovery/user file handling | **Medium** | No recovery channel by design; weak/reused passwords and plaintext CSV sharing remain user-handling risks. Keep manual instructions clear. |
| npm moderate advisories | **Medium** | 22 total / 20 omit-dev reported, no high/critical. Triage graph and update compatible tool versions in a separate controlled dependency phase. |
| Dynamic/Provider file references | **Medium** | Cancellation and cleanup paths exist in source; iOS Files, iCloud providers and share recipient behavior are not native-tested. |
| Integer-centavo/history integrity | **Low after tests** | Synthetic integration results preserve centavos and invariant; full native DB migration/release history still needs device verification. |

## Changes made in Phase iOS-04

- Corrected `src/services/__tests__/fixtures/financialtracker-encrypted-backup-v1.ftbackup` to Expo SDK 58's documented combined AES layout. The fixture is synthetic; no production backup was touched.
- Corrected the AES-GCM test double in `src/services/__tests__/financial-data-portability-test.ts` and added v4 fixture, auth-tag tampering, malformed/unsupported envelope, invalid relationship, duplicate-ID, repeated-restore, ledger history, revisions, soft-delete/archive, summary invariant and monthly aggregate coverage.
- Added this report and appended Phase iOS-04 evidence and limitations to the existing compatibility audit.
- No financial service/runtime app code, records, Android ID, EAS identity or signing material was modified by this phase. Earlier iOS phases' uncommitted work is preserved.

## Automated validation at Phase iOS-04 close

| Check | Result |
|---|---|
| `npx.cmd tsc --noEmit` | Passed |
| `npx.cmd expo lint` | Passed |
| `npx.cmd jest --runInBand` | Passed: 33 suites, 158 tests |
| `npx.cmd expo install --check` | Passed: dependencies are up to date |
| `npx.cmd expo-doctor` | Passed: 20/20 checks |
| Android JS export | Passed: Hermes bundle, 5.2 MB; not an APK/build |
| iOS JS export | Passed: Hermes bundle, 5.0 MB; not a native build |
| `npm.cmd audit --json` | 22 moderate, 0 high, 0 critical; exit 1 because advisories exist |
| `npm.cmd audit --omit=dev --json` | 20 moderate, 0 high, 0 critical; exit 1 because advisories exist |
| Git diff check | Pending final documentation/edit validation at Phase iOS-04.1 close |

## Phase iOS-05 configuration update

Phase iOS-05 has since configured the first-unlock data-protection entitlement, retained SQLite eligibility for system backup, added production/development iOS icon variants, disabled Documents file sharing/open-in-place, and prepared iOS EAS profiles. Final source validation passed: TypeScript, lint, 36 Jest suites / 177 tests, Expo dependency check, Expo Doctor 20/20, Android and iOS JS exports, resolved production/development config, and Git diff check. Native iOS compilation, actual container attributes, OS backup/restore, and device behavior remain unverified. See [VIRAVE_IOS_NATIVE_CONFIGURATION_REPORT.md](VIRAVE_IOS_NATIVE_CONFIGURATION_REPORT.md).

## Native/device requirements identified at Phase iOS-04 close

1. Compile an EAS iOS development build on the approved route; verify Pods, Nitro registration, QuickCrypto, Reanimated/Worklets, SQLite, Crypto, ScreenCapture, FileSystem, DocumentPicker, Sharing, splash and privacy manifests.
2. Compare native QuickCrypto and noble PBKDF2 using a fixed synthetic test vector; test SecureStore `WHEN_UNLOCKED`, device lock/reboot, restore-to-new-device, update and same-bundle uninstall/reinstall.
3. Reproduce all Keychain/database state transitions and decide behavior for existing database plus missing PIN credential. Ensure the future solution preserves intentional no-PIN installs and all Android behavior.
4. Inspect the configured SQLite file protection and system-backup behavior in a generated iOS container; maintain offline operation and manual encrypted-backup recovery.
5. Test app-switcher/interruption overlay, enabled/disabled screen capture, screenshots, screen recording, background/resume and timeout on minimum and current supported iOS versions.
6. Test Files providers, cancelled selection, share-sheet dismissal, temp cleanup, CSV destination handling and backup restore rollback on iPhone/iPad hardware.
7. Test at least one genuine v4/v5 FinancialTracker/Ranpon backup from a safe synthetic installation and a current Android/iOS bidirectional file transfer.

## Readiness decision at Phase iOS-04 close

**Android regression status:** no Android build was generated; the Android JavaScript export and shared test suite pass. Android package identifiers, EAS project identity, signing credentials, release tags and production database contents were not changed.

**iOS status:** **not release ready and not yet native-device validated.** JS compatibility and backup logic are test-covered, but a high-risk missing-credential policy gap, plaintext SQLite/file-protection decisions, native cryptography, Keychain lifecycle, capture behavior, OS backup treatment and real legacy file samples remain open.

Phase iOS-04 audit and test work was complete at that phase boundary. The following Phase iOS-04.1 section records the authorized remediation and supersedes this phase's wait status.

## Phase iOS-04.1 â€” Security hardening and release blocker remediation

The current source implementation, recovery state machine, file-protection and OS-backup analysis, npm advisory triage, risk ratings, and release decision are recorded in [VIRAVE_SECURITY_REMEDIATION_REPORT.md](VIRAVE_SECURITY_REMEDIATION_REPORT.md). Key changes include the PIN-state marker, fail-closed recovery for ambiguous legacy installations, typed encrypted-backup replacement and typed full reset, and a foreground lifecycle commit guard for PIN verification.

This source-phase behavior intentionally affects both platforms where a legacy database has no PIN-state marker and no verifier: it cannot safely infer that no-PIN was intentional. Migration impact and the still-unpatched published Android baseline are explicit blockers. Android package IDs, native config, signing and EAS identity remain unchanged. Full Phase iOS-04.1 validation and its native/device limitations are listed in the remediation report. No native build, APK, signing, push, merge, paid membership or release was performed in this phase.
