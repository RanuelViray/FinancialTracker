# Virave — Phase iOS-04.1 Security Hardening and Release Blocker Remediation

**Application:** Virave 1.2.0 (source branch `feature/ios-support`)
**Date:** 2026-12-12
**Scope:** Missing-PIN fail-closed state, explicit local recovery, lifecycle authentication commit guard, file/OS backup policy assessment, dependency advisory triage, and release readiness.
**Related audits:** [iOS compatibility](VIRAVE_IOS_COMPATIBILITY_AUDIT.md) · [cross-platform security](VIRAVE_CROSS_PLATFORM_SECURITY_AUDIT.md)

## Executive summary

The startup path now records whether PIN protection is intentionally disabled or enabled, and whether PIN setup/removal is in progress. When a database exists but this state is absent or inconsistent with SecureStore, the financial UI remains hidden behind recovery. A successful PIN verification is committed only if the app is still active and no background transition occurred during verification.

Recovery has two explicit options: restore a passphrase-validated encrypted backup after typing `REPLACE` and setting a new six-digit PIN, or erase the local database and PIN credentials after typing `DELETE`. The backup passphrase authorizes only the selected backup; it does not authenticate or reveal the existing local database. Database deletion is verified before PIN credentials are cleared. Normal user-initiated PIN disable remains a separate operation requiring the current PIN.

This change does not encrypt SQLite. At the time of Phase iOS-04.1, the iOS file-protection and backup policy had not been configured. Phase iOS-05 has since set the app's default `NSFileProtectionCompleteUntilFirstUserAuthentication` entitlement and leaves SQLite eligible for system backup. This is still OS-level protection, not SQLCipher; exact database, WAL, SHM, journal, cache and backup attributes must be checked in a generated iOS app. Android `allowBackup: false` remains untouched; Android 12+ device-to-device transfer behavior can vary by OEM, so explicit backup and transfer rules require a separately reviewed native config change.

**Readiness:** source-level remediation and automated checks pass, but iOS remains not release-ready. Native iOS compilation, real Keychain/file attributes, capture privacy, backup transfer, and device lifecycle behavior remain unverified. The published Android tag `v1.2.0-beta.1` predates this remediation and contains the missing-credential bypass described below; no tag, build, signing credential, Android package, or release was changed.

## Verified release and repository baseline

- The active branch is `feature/ios-support`, created from finalized Android source commit `d19e657`, tagged `v1.2.0-beta.1`.
- The tagged Android root layout treats a missing saved PIN as intentional no-PIN mode and mounts the app. Therefore an installation where the database remains but a configured PIN verifier has disappeared can open without PIN. This is a verified source finding in the published baseline, not a claim about a specific user's device.
- Android production/development package IDs remain `com.ranuelglennviray.FinancialTracker` and `.dev`. EAS project identity remains `bbf9f72d-e25c-41c3-aa19-d5448e730214`.
- No generated `ios/` or `android/` project was added. No financial service schema, ledger arithmetic, or real database was modified. Recovery tests use synthetic data.
- Applying the new state rule to a legacy install with a database and no credential/state also leads to recovery: intent cannot be reconstructed safely. This can affect old intentional no-PIN installations after upgrading. A valid encrypted backup can restore the data; otherwise the only implemented path is a clearly confirmed local reset. This migration consequence must be communicated before any security update is distributed.

## PIN-state decision and access policy

The new variant-scoped SecureStore marker uses four durable states: `disabled`, `enabled`, `setup-in-progress`, and `removal-in-progress`. Unknown values are treated as corrupt. Fresh installations persist `disabled` before the database is created, avoiding ambiguity on later launches. SecureStore reads/writes are verified; errors keep the app on a retry screen and do not mount financial screens.

| Database evidence | Marker | PIN verifier | Decision |
|---|---|---|---|
| Absent | Missing | Missing | Fresh no-PIN; persist `disabled`, then initialize |
| Any | `disabled` | Missing | Intentional no-PIN |
| Any | `enabled` | Present | Require PIN |
| Any | `enabled` | Missing | Recovery required |
| Any | setup/removal transition | Present | Require PIN; successful verification commits `enabled` |
| Any | setup/removal transition | Missing | Recovery required |
| Present | Missing | Missing | Recovery required; protects legacy/ambiguous installations |
| Any | Corrupt marker or verifier | Any | Recovery required |
| Absent | Any prior enabled/transition state | Missing | Recovery required; state cannot be assumed intentional |

The marker does not contain the PIN, verifier, database content, or financial data. It is stored in SecureStore with the existing production/development namespace separation. PIN verifier storage remains versioned and retains the current PBKDF2 format and retry throttling. No cryptographic algorithm or iteration count was changed.

PIN setup writes a transitional marker before the credential and marks enabled only after successful credential persistence. A successful PIN check persists `enabled` before returning success. PIN removal marks removal-in-progress before deleting the verifier and writes disabled only after deletion succeeds. Interrupted or uncertain transitions do not open the database without recovery.

The root startup verifier now records app lifecycle generations: if the app backgrounds during asynchronous PIN verification, that result cannot mount the financial app. When the app becomes active during unresolved startup, bootstrap retries. The existing preference-driven lock timeout and privacy cover remain in place. This is app-level access control; it does not encrypt SQLite against filesystem extraction, a compromised process, jailbreak/root, or OS compromise.

## Recovery behavior and data safety

### Restore an encrypted backup

1. Select a file through the system document picker. Files above 50 MiB are rejected; the app attempts to delete its temporary picker copy after reading.
2. Enter the backup's separate passphrase. The existing parser authenticates the backup and validates its schema, relationships, revision/ledger history, and integer-centavo invariants. The preview shows counts only and does not reveal prior local balances.
3. Type `REPLACE`, enter a matching new six-digit PIN, and confirm.
4. The existing DB is opened only for the validated transactional replacement. Existing local financial records are not queried or displayed. PIN state transitions to setup-in-progress; stale verifier keys are cleared only after restore has committed, and the new PIN is then written.
5. The database is closed, and bootstrap is retried into a normal PIN gate.

If validation fails, no database replacement is requested. The restore service retains transactional rollback for database failures. If a failure occurs after database replacement but before new PIN setup completes, the state remains transitional and the app stays gated; the user can retry restoration or deliberately reset. No existing DB content is used as a PIN bypass or backup authority.

### Erase local data

The recovery screen requires the exact text `DELETE`. The app calls Expo SQLite's documented database deletion API, verifies the database and sidecar files are absent, and only then removes old verifier keys and persists disabled state. If deletion or verification fails, credentials are not cleared and startup stays gated. This action is destructive and deletes local financial records; the separate encrypted backup flow is presented before it.

### Limitations

- A SecureStore service outage shows a retryable secure-storage error rather than destructive recovery.
- Recovery depends on the user retaining a valid encrypted backup and its passphrase. There is no password recovery service or cloud account.
- Imported backups and CSV exports remain user-controlled files. CSV is plaintext; shared files can outlive temporary cache cleanup.
- Process death during DB replacement and PIN setup is fail-closed but still needs fault-injection testing on Android and iOS devices.

## File protection and OS backups

The default Expo SQLite database is plaintext SQLite; no SQLCipher is enabled. The SDK 58 Expo SQLite config plugin offers database build options such as FTS and SQLCipher but does not expose an iOS file protection class. The SDK 58 FileSystem config plugin exposes file-sharing/document-in-place options, not protection attributes. Phase iOS-05 sets the app-level default data-protection entitlement; no custom native plugin sets individual file attributes or `NSURLIsExcludedFromBackupKey` on SQLite files.

Apple documents that files without an explicit protection setting use the platform's default file-protection behavior, generally `CompleteUntilFirstUserAuthentication`: unavailable before the first unlock after restart, then accessible while the device is locked. This is OS-managed file encryption and access control, distinct from SQLCipher and the app PIN. Static config cannot prove that Expo SQLite database files and every journal/WAL/SHM/cache file inherit the expected attributes. They have not been inspected on a native app or device.

**Recommended policy for a later native implementation:** inspect actual app-container attributes first; exclude the live database and its sidecars from iCloud/device backup because Virave's supported portability mechanism is the user-created encrypted backup. Then select the strongest protection class compatible with app behavior. `Complete` protection provides a tighter locked-device boundary but requires closing/checkpointing SQLite and handling protected-data-unavailable lifecycle transitions. If that lifecycle cannot be implemented and verified, retain the Apple default rather than setting a class that can break database access. Apply policy consistently to database, sidecars, recovery files, and app-owned backup/CSV cache files; keep user-exported files under the user's chosen provider. Implement through a reviewed Expo config plugin/CNG change, not by hand-editing generated native folders.

Android config currently sets `android.allowBackup: false`, and SecureStore's Expo integration excludes its own preferences from automatic backup. Android documentation notes that some Android 12+ OEM/device-to-device paths may not honor `allowBackup` identically. A future explicit Android backup configuration should exclude the database and credentials from both cloud backup and device transfer using generated `fullBackupContent` and `dataExtractionRules`, then be tested on representative devices. This phase does not change Android native config; it also does not claim that manual encrypted backup is affected.

## Dependency advisory triage

SDK 58 documentation was consulted as required by the repository instructions, along with `npm audit`, `npm ls --all glob minimatch @expo/fingerprint`, and a source search for direct `glob`/`minimatch` imports.

- Current audit snapshot: `npm audit --json` reported 22 moderate, 0 high, 0 critical; `npm audit --omit=dev --json` reported 20 moderate, 0 high, 0 critical. These are time-sensitive registry results and should be refreshed before release.
- The reported issues are in `glob` (including AbortSignal timeout handling and ignore-pattern expansion advisories) and `minimatch` (globparts denial-of-service and `escape()` matching advisories). The advisories include [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4), [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), and [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4). Installed examples include Expo's `@expo/fingerprint@0.22.0` resolving `minimatch@10.2.6`, and Jest/lint graph versions including `glob@10.5.0`, `glob@13.0.7`, and `minimatch@9.0.9`/`10.2.6`; some separately nested `minimatch@3.1.5` nodes are outside those affected version ranges.
- The `glob`/`minimatch` paths are through lint/Jest tooling and Expo's `@expo/fingerprint` graph. No application source directly imports these packages. This does not prove exact native/runtime reachability for a release artifact because no iOS/Android native bundle or SBOM was produced.
- No dependencies were installed, upgraded, removed, or auto-fixed. No advisory fix was attempted; dependency remediation should use SDK-compatible versions and its own regression/build review.
- Expo CLI/fingerprint dependencies may be used by local/EAS build tooling even when absent from the shipped JS bundle. Keep build infrastructure patched, but distinguish build-tool exposure from app-runtime exposure.

## Risk classifications

| Risk | Rating | Status / consequence |
|---|---|---|
| Published Android missing-PIN bypass | **Critical** | Verified in `v1.2.0-beta.1` tagged source. Needs a separately planned Android security patch; current remediation is unbuilt/unreleased. |
| Legacy no-PIN or missing-verifier installation | **High** | Fails closed into recovery. User impact: encrypted backup restore or local data reset; communicate before rollout. |
| Plaintext SQLite and file protection | **High** | First-unlock default data-protection entitlement is configured and OS backup remains enabled. Exact app-container attributes and restore behavior remain unverified; no SQLCipher. |
| Cross-platform lifecycle and database replacement | **High** | State machine and transactional restore have synthetic tests; process kill, device lock, filesystem failure and native SecureStore behavior require device/fault testing. |
| iOS Keychain reinstall/device migration | **High** | `WHEN_UNLOCKED` retained. Keychain persistence and restore behavior have not been tested against real install/update/migration paths. |
| iOS screenshot, recording, app-switcher privacy | **High** | API-level support only; native capture/lifecycle behavior not device-verified. External camera capture cannot be prevented. |
| Dependency moderate advisories | **Medium** | 22 full / 20 omit-dev at audit time, no high/critical. Runtime reachability not established; refresh and review compatible updates before release. |
| Backup passphrase loss and plaintext CSV sharing | **Medium** | No recovery service by design; communicate manual backup/passphrase and CSV handling. |
| Historic real backup corpus | **Medium** | Synthetic v4 and current format tests pass, but real Ranpon/FinancialTracker v5/current user backups were not supplied. |

## Validation status

Focused recovery tests pass: 4 suites / 29 tests. Full suite: 36 suites / 176 tests pass. Typecheck, lint, Expo dependency checks, Expo Doctor, and both JS exports also pass. Current audit totals are 22 moderate / 0 high / 0 critical overall and 20 moderate / 0 high / 0 critical with `--omit=dev`.

| Check | Result |
|---|---|
| `npx.cmd tsc --noEmit` | **Passed** |
| `npx.cmd expo lint` | **Passed** |
| `npx.cmd jest --runInBand` | **Passed:** 36 suites, 176 tests |
| `npx.cmd expo install --check` | **Passed:** dependencies are up to date |
| `npx.cmd expo-doctor` | **Passed:** 20/20 checks |
| Android JS export | **Passed:** Hermes bundle, 5.2 MB; not an APK/native build |
| iOS JS export | **Passed:** Hermes bundle, 5.0 MB; not a native build |
| `npm.cmd audit --json` | **22 moderate, 0 high, 0 critical**; exit 1 due to advisories |
| `npm.cmd audit --omit=dev --json` | **20 moderate, 0 high, 0 critical**; exit 1 due to advisories |
| `git diff --check` | **Passed** |
| Android/iOS IDs, EAS identity, Android release tag | Preserved; final repository check recorded in completion summary |
| iOS native build/device test, Android APK/device test | Not performed; outside this phase |

## Recommended implementation roadmap

1. **Before any security update:** review and approve the legacy no-marker recovery UX and migration notice. Prepare user-facing instructions to create/locate encrypted backups and retain passphrases. Do not offer a silent bypass for old databases.
2. **Android security patch:** separately define release scope for the verified published missing-PIN bypass, account for legacy users, regression-test Android auth/no-PIN lifecycle, then build/sign/distribute only after approval. Preserve package IDs and credentials.
3. **iOS native proof:** approved EAS development build; test Nitro/QuickCrypto and PBKDF2 parity; Keychain lock/reboot, upgrade, reinstall and device migration; screen privacy; app-state races; file provider and restore interruption.
4. **File policy:** inspect database/WAL/SHM/journal/cache attributes and OS backup behavior in a generated iOS app. Design/test the required lifecycle before choosing protection class and backup exclusions; implement through CNG plugin only after approval.
5. **Distribution and release checks:** validate iOS bundle variants, icon/splash/privacy manifests, export-compliance declaration, App Store privacy/permission copy, TestFlight provisioning, and a non-sensitive bidirectional Android/iOS backup corpus. Refresh dependency audit.
6. **Accessibility/device sweep:** smallest supported/current iPhone, Dynamic Island/notch/home indicator, Dynamic Type, VoiceOver, app-switcher, numeric keyboard, date/time picker, reduced motion, and Signature Flow frame behavior.

## Release readiness decision

- **iOS:** **Not ready for TestFlight or App Store distribution.** Phase iOS-05 has configured first-unlock file protection and retained OS backup eligibility, but native compilation and hardware checks are still required; actual file/backup behavior, cryptographic, Keychain, screen capture, and recovery lifecycle behavior need device evidence.
- **Android source:** existing package IDs, EAS identity, signing and native config are preserved. Shared auth bootstrap now fails closed on ambiguous legacy state, which is an intentional security behavior change and may require legacy users to recover. All shared Android behavior requires full regression validation before a patch.
- **Published Android `v1.2.0-beta.1`:** remains unchanged and retains the tagged missing-PIN bypass. Treat it as a known security issue and plan a separate patch/release after approval.
- **Distribution:** no Apple Developer membership or service was purchased; no build, signing, APK, push, merge, or release was performed.

## Phase iOS-05 follow-up

The recommendation above to exclude the live database from OS backups was reviewed and not adopted in Phase iOS-05: the SQLite database remains eligible for system backups to avoid silently excluding the user's only local copy. A separate passphrase-encrypted export remains available for manual portability. The app now configures `NSFileProtectionCompleteUntilFirstUserAuthentication`, but its actual database/sidecar attributes and restore behavior still need native device verification. See the [Phase iOS-05 native configuration report](VIRAVE_IOS_NATIVE_CONFIGURATION_REPORT.md) for current configuration and final validation.

## Primary documentation

- [Expo SDK 58 documentation index](https://docs.expo.dev/versions/v58.0.0/)
- [Expo SQLite, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/)
- [Expo FileSystem, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/filesystem/)
- [Expo SecureStore, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/)
- [Expo DocumentPicker, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/document-picker/)
- [Apple: Encrypting your app's files](https://developer.apple.com/documentation/uikit/encrypting-your-app-s-files)
- [Apple: Complete until first user authentication](https://developer.apple.com/documentation/foundation/fileprotectiontype/completeuntilfirstuserauthentication)
- [Apple: Exclude a file from backups](https://developer.apple.com/documentation/foundation/urlresourcekey/isexcludedfrombackupkey)
- [Android Auto Backup](https://developer.android.com/identity/data/autobackup)
