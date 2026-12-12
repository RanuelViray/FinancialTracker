# Virave iOS Compatibility Audit

**Phase:** iOS-01 audit plus iOS-02 and iOS-03 implementation status
**Audited release:** Virave `v1.2.0-beta.1` (`1.2.0`)
**Source commit:** `d19e657` (`master`, tagged `v1.2.0-beta.1`)
**Branch:** `feature/ios-support`
**Expo / React Native:** Expo SDK 58 (`expo@58.1.3`), React Native `0.88.2`, React `19.3.0`
**Date:** 2026-12-12

## Executive summary

Virave's financial model and installed native stack are suitable for iOS at the documented API level. The app uses platform-neutral Expo SQLite, SecureStore, Crypto, FileSystem, DocumentPicker, Sharing, Router, Reanimated and Safe Area Context. Its account, transaction, history, encrypted-backup and CSV workflows remain shared. Phase iOS-02 adds explicit production/development iOS bundle identifiers, an explicit unlocked-device Keychain accessibility class, guarded recovery for an iOS Keychain PIN orphaned from all local SQLite files, and Expo SDK 58's native iOS app-switcher privacy overlay. Android identifiers and EAS identity remain unchanged.

The production bundle-ID blocker is resolved in `app.config.ts`: `com.ranuelglennviray.virave` for production and `com.ranuelglennviray.virave.dev` for development. Phase iOS-05 adds dedicated iOS icons, sets the SDK-verified iOS 16.4 minimum and first-unlock file-protection entitlement, and prepares separate EAS iOS profiles. Expo's resolved production and development configurations retain the Android package identifiers and EAS project ID. Export-compliance classification and native file/backup attributes still need Apple account and device validation. Expo SDK 58 documents iOS 16.4+ and Xcode 26.4+ as its baseline.

The most important security difference is that iOS Keychain values may survive app deletion and reinstall with the same bundle ID, while the app's SQLite container is removed. On iOS, if a PIN credential exists but the database, rollback journal, and `-wal`/`-shm` files are all absent, the app now offers a typed `RESET` recovery. The service rechecks for database artifacts immediately before deleting either Keychain PIN key and fails closed if the location cannot be checked or a database artifact exists. iOS background privacy now also calls Expo ScreenCapture's native app-switcher blur. Both native behaviors still require physical-device validation.

Phase iOS-04.1 subsequently added a durable PIN-state marker, fail-closed handling when a saved credential is missing or inconsistent with existing data, an encrypted-backup restore route, an explicitly confirmed full reset, and a lifecycle guard against committing PIN authentication after the app backgrounds. The legacy-state recovery consequence and full assessment are in [VIRAVE_SECURITY_REMEDIATION_REPORT.md](VIRAVE_SECURITY_REMEDIATION_REPORT.md).

**Readiness:** the scoped JavaScript changes have passed automated validation, but native iOS compilation and real-device privacy, Keychain, file protection, backup, and lifecycle behavior remain unverified. No signed iOS or Android build has been made.

## Repository and release baseline

- Before branching, the working tree was clean: `master...origin/master` had no changes.
- `master`, `origin/master`, `origin/HEAD`, `feature/account-classification`, and tag `v1.2.0-beta.1` all pointed to `d19e657`, the Android release commit.
- Created `feature/ios-support` directly from that commit. The Android release source and identifiers are unchanged.
- No `ios/` or `android/` native directories exist. This is an Expo Continuous Native Generation project; native configuration should remain in Expo config and plugins.
- The existing EAS project ID is `bbf9f72d-e25c-41c3-aa19-d5448e730214`; keep it unchanged.
- Phase iOS-02 validation: `npx.cmd expo lint`, `npx.cmd tsc --noEmit`, full Jest suite (recorded below), `npx.cmd expo install --check`, Expo Doctor, Expo config resolution for both variants, and Android/iOS JavaScript exports.
- JavaScript exports are not native builds. Expo Doctor does not compile pods or verify provisioning. No Android APK, signed iOS build, device registration, membership purchase, push, merge, or release was initiated.

## Dependency compatibility matrix

Expo packages below were checked against the installed SDK 58 documentation and the installed versions from `npm ls --depth=0`. “Supported” means the package documents iOS support; it is not a substitute for compiling and device testing this exact dependency set.

| Installed dependency | iOS status | Audit notes |
|---|---|---|
| `expo@58.1.3`, `react@19.3.0`, `react-native@0.88.2` | Supported | SDK 58 targets RN 0.88 / React 19.3. The SDK baseline is iOS 16.4+ and Xcode 26.4+. |
| `@expo/ui@58.1.2` | Supported | Provides native SwiftUI and Jetpack Compose surfaces. `DateTimePicker` is used in transaction entry; validate the exact Community API and visual behavior on iOS. |
| `@noble/hashes@2.4.0` | Supported | JavaScript PBKDF2/SHA-256 implementation is portable. Backup key derivation uses this implementation on both platforms. |
| `expo-constants@58.0.16`, `expo-crypto@58.0.9`, `expo-device@58.0.5` | Supported | Expo SDK modules. `expo-crypto` provides the app's random bytes and AES-GCM backup operations on iOS. |
| `expo-dev-client@58.0.23` | Supported | Required for native modules absent from Expo Go, including QuickCrypto. Native iOS development requires a development build. |
| `expo-document-picker@58.0.5`, `expo-file-system@58.0.18`, `expo-sharing@58.0.24` | Supported | The existing backup import/export uses iOS system document and share sheets and the SDK 58 `File` / `Paths` API. No photo-library permission is apparent from this flow. |
| `expo-font@58.0.12`, `expo-image@58.0.19`, `expo-glass-effect@58.0.6` | Supported | SDK modules have iOS implementations. Glass effect is installed but no direct use was found in application source. |
| `expo-linking@58.0.17`, `expo-router@58.1.0` | Supported | Router uses native stack navigation and modal presentation. Current app scheme is `financialtracker`; development uses `financialtracker-dev`. |
| `expo-navigation-bar@58.0.4` | Android only | The root layout imports it but renders `NavigationBar` only when `Platform.OS === 'android'`. Keep all calls guarded; confirm the iOS native project resolves the package without requiring its Android-only native module. It should not drive iOS design. |
| `expo-screen-capture@58.0.6` | Supported with platform differences | The implementation now uses iOS-only `enableAppSwitcherProtectionAsync(0.85)` for the existing background privacy preference, while retaining `preventScreenCaptureAsync` for the separate screenshot/recording preference. It is not equivalent to Android `FLAG_SECURE`; both paths need real-device verification. |
| `expo-secure-store@58.0.4` | Supported | iOS stores values in Keychain. Its uninstall/reinstall persistence differs from Android and is material to PIN lifecycle design. Current PIN flow does not request biometrics. |
| `expo-splash-screen@58.0.15` | Supported | Config plugin and `preventAutoHideAsync` / `hide` are used. The current splash image and background are shared configuration; test the native iOS launch screen on a release-like build. |
| `expo-sqlite@58.0.19` | Supported | SDK 58 documents Android and iOS. Current provider and repository code use supported SQLite APIs. No SQLCipher is enabled; records are plaintext in the app database. |
| `expo-status-bar@58.0.6`, `expo-system-ui@58.0.7` | Supported | App appearance is automatic and screens choose theme colors. Validate status-bar contrast and navigation backgrounds on devices. |
| `expo-symbols@58.0.5` | Supported | iOS symbols are selected by `AppIcon`; verify SF Symbol availability and fallbacks on minimum supported iOS. |
| `expo-web-browser@58.1.0` | Supported | Installed; no critical financial flow depends on it. |
| `react-native-gesture-handler@3.3.0`, `react-native-screens@4.31.0`, `react-native-safe-area-context@5.11.1` | Supported | Native navigation, safe areas and gestures support iOS. These are normal Expo Router dependencies. |
| `react-native-reanimated@4.7.1`, `react-native-worklets@0.13.0` | Supported | SDK 58 recommends Reanimated `4.7.1`; the Expo Babel preset auto-configures the Worklets/Reanimated plugin. Signature Flow uses shared values and animated styles rather than per-frame React state updates. |
| `react-native-nitro-modules@0.37.2`, `react-native-quick-crypto@1.1.10`, `react-native-quick-base64@3.0.3` | iOS native support; build validation required | QuickCrypto's documented Expo setup requires Nitro Modules, a config plugin and a custom native build; it is not available in Expo Go. Nitro `0.37.2` meets the package guidance for RN 0.88+. Verify CocoaPods/Xcode compilation and PBKDF2 parity on iOS before release. |
| `react-native-web@0.21.4`, `react-dom@19.3.0` | Not native iOS runtime dependencies | Used for the web target. The current web output is server-based and is not, by itself, a finished offline PWA. |
| `jest-expo@58.0.16`, Jest, Testing Library, TypeScript, ESLint and type packages | Development tooling | Not shipped as application runtime. Existing validations pass; they do not prove native compilation. |

### APIs and configuration plugins

- Configured plugins are `expo-router`, `expo-splash-screen`, `expo-sqlite`, `expo-secure-store`, `react-native-quick-crypto`, and `expo-sharing`. These are the relevant native setup points identified in the current config.
- `expo-document-picker` and `expo-file-system` use SDK native modules but the current flow does not require extra iOS usage strings. The picker is limited to user-selected files rather than the photo library.
- `expo-screen-capture` has no required iOS user permission description. Its Android screenshot-listener permission behavior is separate from iOS.
- No use of Android-only APIs was found in the financial services. `expo-navigation-bar` is the only explicitly Android-only module import found, and its rendered use is platform-guarded.
- QuickCrypto is the main native build uncertainty: its iOS pod and generated-project integration cannot be validated on this Windows host without an EAS iOS build or a Mac/Xcode build. The app already declares its config plugin; no dependency was added or upgraded.
- No unsupported API was identified from static inspection. The iOS native build remains unverified.

## Financial functionality and data portability

| Feature | iOS assessment |
|---|---|
| Current Funds, Savings, Physical Cash classifications | Platform-neutral account data and repository logic. Supported classifications are persisted independently and included in financial snapshots. |
| Account create/edit and Add/Subtract/Transfer | Shared TypeScript services and SQLite repositories; no Android-specific financial operation found. Integer centavos remain the stored amount representation. |
| Delete Account | Shared soft-delete flow retains transactions, opening balances, revisions and transfers. The typed `DELETE` confirmation and optional PIN check are UI/application logic, not Android APIs. |
| Historical records and monthly summaries | Shared repositories and date utilities. The code explicitly calculates Manila calendar dates; confirm locale display and DST/time-zone edge cases with iOS device settings. |
| Encrypted backup/restore | Platform-neutral JSON envelope and algorithms described below. File selection and sharing use iOS document/share sheets. |
| CSV export | Shared CSV generation, written to a temporary app-cache file and passed to the native share sheet. CSV is plaintext and should remain disclosed as such. |

Financial money is stored and validated as integer centavos. Database schema and snapshot validation are implemented in shared services, so iOS should not introduce floating-point currency conversion. Keep all service invariants and regression coverage unchanged in implementation.

### Encrypted backup format

The current envelope is `financialtracker-encrypted-backup`, format version 1. It records database version, `PBKDF2-HMAC-SHA256`, 600,000 iterations, a 16-byte random salt, and `AES-256-GCM`; backup payloads are JSON and authenticate format/version/KDF/cipher/database version as additional authenticated data. The derived key is 32 bytes. The app uses Expo Crypto for secure random bytes and AES-GCM, and `@noble/hashes` for PBKDF2-HMAC-SHA256. iOS's documented GCM tag is 16 bytes, matching the default used here. The format uses the combined IV + ciphertext + tag representation from Expo Crypto.

The database snapshot serializes account classifications, account rows including `deleted_at`, transactions, revisions, and preferences. Older v4/v5 backup rows that lack `deleted_at` are accepted and normalized by the import/restore path. Restore validates before replacement and preserves the local PIN/preferences as currently implemented. There is no account, server, or mandatory sync dependency.

**Assessment:** Android-to-iOS backup restoration is expected to be compatible because the format and algorithms are platform-neutral and both platforms use the same versioned envelope and payload. Existing portability tests cover supported historic formats, but cross-platform ciphertext round-trip has not been run on iOS. Phase iOS-02 must verify an Android-created backup on iOS and vice versa, including soft-deleted accounts and financial summaries, before release.

### CSV and temporary files

Backup and CSV output is written under `Paths.cache`, then opened by `expo-sharing`; the app attempts to delete the temporary file after the share sheet returns and again in `finally`. Phase iOS-05 applies the app's default first-unlock data-protection entitlement to app-owned files. Cache cleanup cannot revoke copies the user intentionally saves to another app or provider. Confirm cancellation, provider errors, and native cleanup behavior on device; do not treat app-cache placement or file protection as CSV encryption.

## iOS security differences

### PIN and Keychain

- PIN credentials are versioned JSON containing salt, PBKDF2-SHA256 verifier, iteration count, failed-attempt counter and retry timestamp. The PIN is not stored in plaintext.
- Native PBKDF2 uses QuickCrypto when its Nitro hybrid object is available; the current JavaScript fallback uses `@noble/hashes`. The same 600,000-iteration, 32-byte SHA-256 derivation format is intended on both paths. Verify byte-for-byte parity on iOS hardware and a migration from an existing Android backup/data set.
- `expo-secure-store` maps to iOS Keychain and Android Keystore-backed storage. All PIN writes now explicitly set `keychainAccessible: WHEN_UNLOCKED` on iOS; Android writes keep their existing options. The verifier is unavailable while the device is locked, and the accessibility class stays aligned with SecureStore's default migration policy so it can accompany a restored app database when the OS supports that restore path.
- An iOS reinstall can retain the PIN verifier while removing SQLite. Startup checks the configured SQLite database directory without opening or creating the database. When the PIN exists and the main database, rollback journal, `-wal`, and `-shm` files are all absent, a recovery screen explains the loss and requires the user to type `RESET`. Immediately before deletion, the service repeats the file check and deletes both legacy and current PIN keys only in this no-database case. File-check errors and any database artifact retain the normal PIN gate. Encrypted backups are not changed. This recovery logic is covered by eligibility and UI tests; actual iOS Keychain/file behavior remains to be device-tested.
- The app does not currently use biometric `requireAuthentication`. Therefore, no Face ID prompt is involved and `NSFaceIDUsageDescription` is not currently required. Add that string only if a later approved feature uses Face ID.
- Development and production bundle IDs should differ so their Keychain namespaces and app data remain isolated.

### Database and backup encryption

- `expo-sqlite` is configured without SQLCipher. App PIN authentication gates the interface but does not encrypt local SQLite records at rest; this is already disclosed in settings and release notes. iOS support must preserve that disclosure and not describe Keychain PIN storage as database encryption.
- Encrypted backups use a separate passphrase and AES-GCM. CSV exports are unencrypted.
- Android `allowBackup: false` has no effect on iOS. Phase iOS-05 keeps the SQLite database eligible for system device backups, sets the default data-protection entitlement to `NSFileProtectionCompleteUntilFirstUserAuthentication`, and disables iOS Documents file sharing/open-in-place. Native restore and file attributes still need device validation.
- Keep encryption behavior and backup format unchanged during platform porting. Separately confirm App Store export-compliance answers for the app's standard cryptography; do not set `ITSAppUsesNonExemptEncryption` to false until the app's complete crypto use has been classified against Apple's current rules.

### App lifecycle, background privacy and capture

- The preference provider listens to React Native `AppState`. When the app leaves active state it overlays a Virave privacy cover if enabled and locks immediately for the immediate timeout; on return it calculates elapsed time and applies the configured timeout. iOS background privacy now additionally enables Expo's native interruption/app-switcher blur, which activates at the UIKit lifecycle boundary; Android retains the existing React cover and `FLAG_SECURE` capture option.
- React state updates can race with iOS's app-switcher snapshot. Test the switcher preview with background privacy both enabled and disabled, force-quit/relaunch, incoming interruptions, and fast background/foreground transitions.
- ScreenCapture `preventScreenCaptureAsync` is used for the screen-capture preference on native platforms. The installed Expo SDK 58 iOS module observes `UIScreen.capturedDidChangeNotification` and places a native black blocker over captured content; it also uses its screenshot-protection implementation. Expo's separate app-switcher API supplies the iOS background blur. These mechanisms differ from Android's `FLAG_SECURE`, cannot stop an external camera, and need physical-device validation. Do not make an absolute “screenshots impossible” claim.
- iOS sends screenshot notifications after a screenshot is taken; screenshot-listener notification is not the same as preventing that screenshot. Recording detection and notification behavior should be tested separately from the app's prevention preference.
- Automatic lock on app inactivity is application-level PIN gating, not Face ID or device passcode reauthentication. Validate timeout behavior when the OS suspends JavaScript and after process termination.

## UI/UX compatibility findings

| Area | Findings and iOS validation |
|---|---|
| Notch / Dynamic Island | Main pages use `react-native-safe-area-context`; `AppPage` applies top/left/right insets. Verify on iPhone models with a notch and Dynamic Island, including rotation if portrait lock is later relaxed. |
| Home indicator | Tab layout reads bottom insets and adds bottom padding. Main pages intentionally omit bottom safe-area edges because the tab bar handles it. Check modal sheets and scroll endings on home-indicator devices. |
| Keyboard | Account and transaction forms use `KeyboardAvoidingView` with iOS `padding`. Transaction amount fields use `decimal-pad`. Test small screens, large accessibility text, focused modal sheets and keyboard dismissal. Decimal keypads often lack a return/done key, so the visible submit/close actions must remain reachable. |
| Navigation gestures | Expo Router native stack is used with custom headers and `presentation: 'modal'` for create/edit/details/transaction routes. Confirm native swipe-back and modal swipe dismissal preserve unsaved form state and do not bypass required confirmation. |
| Modal presentation | React Native `Modal` also appears for settings, history filters, delete and PIN flows. These do not automatically become native form sheets; review safe areas, keyboard resize, VoiceOver focus and dismissal behavior individually. |
| Date/time | Transaction entry uses `@expo/ui/community/datetime-picker`, not a separate Android date picker. It is native-capable on iOS; verify its iOS presentation, minimum/maximum dates, locale, Manila date interpretation and edit/backdate flows. |
| Light/dark | `userInterfaceStyle: automatic` and app theme hooks support system appearance. Splash dark config currently repeats the dark green appearance; check launch handoff and all modal sheets in both themes. |
| Dynamic Type / VoiceOver | React Native text allows font scaling by default and buttons expose accessibility roles/labels. However, many layouts use fixed font sizes, heights and line-heights; inspect at the largest accessibility sizes for clipping, overlapping, and scroll reachability. Check VoiceOver focus order on custom PIN pad, typed DELETE confirmation and modal flows. |
| Responsive layout | `useWindowDimensions`, a narrow-screen padding rule, max content width and compact PIN layout are already present. Exercise small iPhones and split-width layouts if iPad support is intended. |
| Signature Flow animation | Reanimated worklets/shared values drive a 2.8-second opening sequence, with a reduced-motion path. It avoids per-frame React updates and should perform well, but validate under iOS reduced-motion settings, slower devices, app resume and native splash handoff. |
| Visual identity | Virave color/wordmark/symbol assets are present. Current launcher icon assets are named for Android and the iOS icon references the Android icon. Produce/approve a platform-appropriate 1024px iOS icon variant while retaining Virave branding and Android assets. |

## Required iOS configuration changes and implementation status

| Setting | Recommended direction |
|---|---|
| Production bundle ID | **Implemented and resolved:** `com.ranuelglennviray.virave`. Not registered with Apple. |
| Development bundle ID | **Implemented and resolved:** `com.ranuelglennviray.virave.dev`. Not registered with Apple. |
| Display names | **Resolved:** `Virave` and `Virave DEV`. |
| Android IDs / EAS | **Verified unchanged:** `com.ranuelglennviray.FinancialTracker`, its `.dev` variant, and EAS project ID `bbf9f72d-e25c-41c3-aa19-d5448e730214`. Signing was not accessed or changed. |
| App icon | **Configured:** dedicated 1024-square opaque iOS assets for production/development light, dark and tinted appearances; Android launcher assets remain untouched. Native appearance still needs checking. |
| Native splash | **Configured:** iOS uses the Virave symbol, deep forest background and 144pt contain sizing matching the Signature Flow opening mark. Release-like launch handoff remains untested. |
| Minimum iOS | **Configured:** `16.4`, matching Expo SDK 58 and QuickCrypto's plugin floor. Confirm generated Xcode project target later. |
| Info.plist | No camera, contacts, microphone, location, photo-library or biometric permission is indicated by current flows. Add a usage description only if a future approved feature requests that protected resource. Avoid unnecessary permission prompts. |
| Encryption declaration | Review `ITSAppUsesNonExemptEncryption` and App Store Connect export-compliance questions for Expo AES-GCM, PBKDF2 and QuickCrypto. Declare based on Apple's current classification; do not infer from Android settings. |
| File protection | **Configured:** explicit default `NSFileProtectionCompleteUntilFirstUserAuthentication` entitlement; SQLite remains in OS device backups. Inspect actual DB/sidecar/cache attributes and restore behavior on device. |
| Privacy manifests | **App declaration configured:** no app-target collection/tracking/reason APIs found in reviewed source; vendor manifests exist in inspected packages. Verify final merged bundle and App Store privacy report from an iOS archive. |
| EAS profiles | **Prepared:** iOS development, simulator, internal-device and production profiles use `sdk-58`; no signing/build initiated. Standard device distribution requires Apple signing/membership. |
| Scheme | Keep production `financialtracker` and development `financialtracker-dev`, unless a reviewed product rename justifies changing deep-link compatibility. |

`app.config.ts` now explicitly selects the proposed iOS ID for both variants. `npx expo config --json` resolved the production/development display names, iOS IDs, Android IDs, and project ID as expected. Existing `eas.json` build profiles were left unchanged; a future release phase should add/verify iOS distribution-specific profile configuration before distribution.

## Risk classifications

| Risk | Severity | Rationale / exit condition |
|---|---|---|
| Bundle ID Apple registration and signing | **Medium / distribution prerequisite** | Distinct IDs are configured and Expo resolution is verified; Apple registration and signing/provisioning are intentionally not initiated. |
| QuickCrypto + Nitro iOS build not verified | **High** | Native module is central to fast PIN verification. Build using EAS/Mac, verify pods and `Pbkdf2` registration, and confirm the fallback does not silently mask a broken native install. |
| Keychain survives reinstall while SQLite does not | **High** | Can strand the user behind a stale PIN after reinstall. Design an explicit recovery path and verify actual uninstall/reinstall lifecycle. |
| Privacy cover / capture guarantee on iOS | **High** | iOS app-switcher snapshots and capture notifications differ from Android. Validate on real devices and avoid overstating protection. |
| Ciphertext parity and Android-to-iOS restore | **High** | Format is designed to be portable, but no native iOS round-trip has been run. Test bidirectional restore and retained deleted-account history. |
| iOS file protection / local database at rest | **High** | Default data-protection entitlement is configured, but native file attributes and system restore are unverified; SQLite is not SQLCipher encrypted. |
| Production icon and app identity | **Medium / configured** | Distinct IDs and dedicated variant icon assets resolve. Apple registration and native appearance review remain. |
| Keyboard, Dynamic Type, native modal gestures | **Medium** | Shared layouts are responsive and safe-area-aware, but native iOS behavior can expose clipping or accidental dismissal. Test all financial forms and critical dialogs. |
| Date/time and regional display | **Medium** | Manila-calendar business logic is shared, but native picker locale and display behavior require iOS validation. |
| Distribution / signing dependency | **Medium** | Windows can use EAS cloud builds, but physical-device distribution and App Store workflows require Apple's provisioning and, for standard routes, paid membership. |

## Recommended implementation roadmap

1. **Configuration foundation — source complete:** IDs, icon/splash, iOS 16.4 target, file-protection default, privacy declaration and EAS iOS profiles resolve; verify generated output on native build before distribution.
2. **Native build validation:** create an EAS iOS development build from Windows/cloud or build on Mac. Resolve QuickCrypto/Nitro pods, verify Reanimated/Worklets and Router plugin generation, inspect privacy manifests and native config. Avoid hand-editing generated native folders.
3. **Security validation:** verify PIN setup, derivation, lockout, Keychain persistence and recovery; test immediate and delayed auto-lock, privacy cover, app-switcher preview, screenshot prevention/listener, recording behavior, force-quit/relaunch, locked-device access and file protection.
4. **Functional and portability validation:** exercise account classifications, create/edit, Add/Subtract/Transfer, soft deletion and `DELETE` confirmation, historical/month summaries, cents arithmetic, CSV export, encrypted backup/restore. Restore Android-created backups on iOS and iOS-created backups on Android, including old formats and soft-deleted accounts.
5. **iPhone UX pass:** test smallest and current iPhone sizes, Dynamic Island/notch, home indicator, both appearances, VoiceOver, large Dynamic Type, keyboard, decimal pad, date picker, native back/modal gestures and reduced motion. Repair only issues found while preserving Virave's design and Android release behavior.
6. **Release hardening:** run project lint/typecheck and full regression suite; run Expo compatibility/doctor checks; review Apple's privacy, encryption/export compliance, screenshots, metadata and support claims. Then select internal TestFlight or production App Store distribution.

## Distribution options and costs

| Route | Cost / membership | Windows implications |
|---|---|---|
| EAS iOS development build | Expo Free currently includes up to 15 low-priority iOS builds per month. Paid tiers are optional; Apple signing is separate. | EAS cloud can compile iOS from Windows. A signed physical-device build requires Apple program signing; simulator builds do not require physical-device provisioning. Windows cannot run Xcode or iOS Simulator locally. |
| iOS Simulator build | No Apple Developer Program membership is generally needed for simulator-only testing; EAS cloud can make simulator builds. | Can be built remotely, but simulator execution requires a Mac/Xcode or a supported remote simulator service. |
| Free personal-device testing with Xcode | No paid membership for basic Xcode development on personal devices. Personal Team limits currently include 3 devices, 3 installed apps per device and 7-day provisioning profiles. | Requires a Mac with Xcode; Windows cannot run it. The current native modules mean Expo Go alone is not adequate. |
| Ad hoc internal distribution | Apple Developer Program: **US$99 per membership year** (regional pricing may vary); register device identifiers and provision builds. | Cloud EAS builds can be initiated from Windows, but Apple credentials/device registration and annual membership are required. |
| TestFlight | Apple Developer Program: **US$99 per membership year**. TestFlight is Apple's beta channel; App Store Connect processing/review applies. | EAS cloud build and submit can be driven from Windows; local Xcode is not required. |
| App Store | Apple Developer Program: **US$99 per membership year**. Apple review and ongoing policy/compliance obligations apply. | EAS cloud build/submit works from Windows; metadata, signing and review still require Apple account access. |
| PWA / web app | Can be $0 with free hosting and a free subdomain; a custom domain or paid hosting is optional. It is a separate product path. | Windows-friendly. The current web server output is not a complete installable offline PWA; Expo SQLite web needs suitable cross-origin isolation configuration, and native Keychain, QuickCrypto, screen-capture controls and iOS native dialogs do not carry over with equivalent guarantees. |

As checked December 12, 2026, Apple lists the standard Developer Program at US$99/year and Expo Free includes up to 15 low-priority iOS builds monthly. Free Personal Team provisioning is time-limited. No membership was purchased and no paid service was started. See [VIRAVE_IOS_NATIVE_CONFIGURATION_REPORT.md](VIRAVE_IOS_NATIVE_CONFIGURATION_REPORT.md) for current official source links and the full distribution comparison.

## Phase iOS-02 implementation and validation

| Check | Result |
|---|---|
| TypeScript (`npx expo tsc --noEmit` equivalent: `npx.cmd tsc --noEmit`) | **Passed** |
| Expo Lint (`npx.cmd expo lint`) | **Passed** |
| Jest (`npm.cmd test -- --runInBand`) | **Passed:** 32 suites, 150 tests |
| Expo SDK dependency compatibility (`npx.cmd expo install --check`) | **Passed:** dependencies are up to date |
| Expo Doctor (`npx.cmd expo-doctor`) | **Passed:** 20/20 checks |
| Resolved Expo config | **Passed:** production and development names, iOS bundle IDs, preserved Android package IDs, and EAS project ID verified |
| Android JavaScript export | **Passed:** Hermes bundle exported, 5.2 MB |
| iOS JavaScript export | **Passed:** Hermes bundle exported, 5.0 MB |
| Git diff whitespace validation (`git diff --check`) | **Passed** |

The new tests cover iOS-only recovery eligibility, the explicit `RESET` gate, recovery failure remaining locked, iOS app-switcher privacy API selection, and both resolved app variants. The existing backup portability and financial invariant suites are included in the passing full run.

Expo exports only exercise Metro's platform resolution and JavaScript bundling. They do not compile or link QuickCrypto/Nitro, CocoaPods, Expo native modules, privacy manifests, Info.plist, or signing. SQLite initialization, Keychain accessibility and uninstall/reinstall recovery, screenshot/recording blockers, app-switcher snapshots, native date picker, share/document flows, and iPhone UI still require an iOS native build and physical-device testing.

## Release readiness assessment

**Android:** package IDs, signing credentials, launcher assets, version, financial storage, EAS Android profiles and published release were not changed. Android JavaScript export and all shared regression tests pass. No APK was generated.
**iOS:** the proposed production/development IDs resolve correctly, and both JavaScript bundles export. Native build readiness remains unconfirmed because QuickCrypto/Nitro and generated iOS project integration have not been compiled. iOS icon review, export-compliance decision, file-protection policy, native EAS distribution profile review, and physical-device testing remain.
**Phase status at iOS-03 close:** Phase iOS-02 scoped implementation and automated validation are complete. Phase iOS-03 static UI compatibility changes and requested checks are recorded below. No membership, Apple registration, provisioning profile, signed build, push, merge, or release was initiated. Phase iOS-04 results supersede the wait status below.

## Official documentation consulted

- [Expo SDK 58 version reference and supported platform baseline](https://docs.expo.dev/versions/v58.0.0/)
- [Expo SDK documentation index (`llms.txt`)](https://docs.expo.dev/llms.txt)
- [Expo SQLite, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/)
- [Expo SecureStore, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/)
- [Expo ScreenCapture, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/screen-capture/)
- [Expo Crypto, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/crypto/)
- [Expo FileSystem, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/filesystem/)
- [Expo DocumentPicker, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/document-picker/)
- [Expo Sharing, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/sharing/)
- [Expo SplashScreen, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/splash-screen/)
- [Expo Reanimated, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/reanimated/)
- [Expo Router, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/router/)
- [Expo UI and native SwiftUI/Jetpack Compose components, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/ui/)
- [React Native Quick Crypto setup](https://margelo.github.io/react-native-quick-crypto/docs/introduction/complete-setup)
- [Expo cloud build overview](https://docs.expo.dev/build/introduction/)
- [Expo local-build platform support](https://docs.expo.dev/build-reference/local-builds/)
- [Apple Developer Program enrollment and fee](https://developer.apple.com/help/account/membership/program-enrollment/)
- [Apple Developer Program distribution and membership](https://developer.apple.com/programs/whats-included/)

## Phase iOS-03 — iPhone UI/UX and responsive optimization

### Screen-by-screen compatibility findings

| Screen / flow | Findings and changes | Remaining native validation |
|---|---|---|
| Home | Existing shared V-wallet/two-tone wordmark/tagline, total balance masking, three independent classifications, responsive amount fitting, equal Add/Subtract/Transfer actions, breakdown, accounts, monthly totals and recent transactions are preserved. Quick actions now have equal minimum sizing and can grow with larger text instead of being locked to 92pt. No financial calculation changed. | Check very large Dynamic Type, long account names and maximum supported balances on compact iPhones. |
| Accounts | Shared brand header was already present. Classification chips now wrap instead of competing for a single row on 320pt and other narrow viewports. Monetary values retain font fitting and hidden-balance labels. | Verify chip wrapping and VoiceOver radio navigation on physical devices at all listed widths. |
| History | Shared brand header and safe-area-aware list were already present. Filter and month overlays are bounded by scrollable option lists; month/category/account data behavior is unchanged. | Review overlays, month selection and VoiceOver focus in native modal presentation. |
| Settings | Shared brand header, scrollable content, safe-area-aware PIN/data-management sheets and theme-aware colors were already present. No settings or security behavior changed. | Check large text, keyboard, share/document sheets and VoiceOver modal focus. |
| Account add/edit | Existing keyboard avoidance, scrolling `AppPage`, decimal keypad for the initial amount, wrapped choice groups and visible submit/cancel controls are retained. iOS scrolling now dismisses the keyboard interactively. Native swipe dismissal is disabled for these form routes so drafts require explicit Cancel/back navigation. | Test focus-to-scroll, keyboard overlap and Dynamic Type on a short iPhone. Confirm exact DELETE and PIN flow in the account details sheet. |
| Add/Subtract/Transfer and transaction edit | Existing decimal amount field, scrollable form, date/time picker, active-account modal, preview and submit safeguards are preserved. The account picker modal now applies top/bottom/left/right safe-area insets. iOS scroll pages dismiss the keyboard interactively. Swipe dismissal is disabled for transaction entry/edit routes; the explicit Cancel control remains available. | Verify decimal-pad entry, inline date/time picker, keyboard reachability, native modal sizing and cancellation while saving on device. |
| PIN lock | Existing large brand mark, scrollable safe-area gate, six-digit keypad, 58pt minimum keys, retry protection and masked six-dot progress are retained. The gate already scrolls when content exceeds available height. | Check smallest supported height, landscape if supported, largest Dynamic Type and VoiceOver focus. PIN digits are not exposed in labels. |
| Signature Flow | Existing Reanimated shared-value/worklet stroke drawing, logo/wordmark mask, reduced-motion path, splash handoff and effect cleanup (`clearTimeout`/`cancelAnimation`) were retained. Animation sizing derives from window width. | Target is smooth 60 FPS; no iPhone performance measurement is claimed. Measure on supported hardware, including reduced motion, background/resume and cold launch. |
| Delete, PIN, backup/restore, CSV and history sheets | Critical React Native modals already use safe-area containers and scrollable content where needed. Busy states disable cancel actions around destructive/financial operations. No confirmation or authorization logic changed. | Validate native presentation, keyboard behavior, VoiceOver focus, file providers and cancellation behavior on iOS. |
| Bottom tabs | Home, Accounts, History and Settings routes, icons, labels and bottom-inset padding were already configured. They remain unchanged and continue to use the existing Expo Router navigator. | Confirm home-indicator spacing, tab labels under accessibility text settings and interactive back behavior on device. |

### Implemented layout and interaction changes

- `AppPage` keeps its current safe-area ownership: top/left/right insets are applied to main screens and the tab navigator owns bottom inset spacing. The shared scroll view now uses iOS `keyboardDismissMode="interactive"`; Android remains `none` and its previous keyboard behavior is preserved.
- Account classification filters use flex wrapping, so long labels can move to another row without clipping. The 320, 375, 390, 393, 402, 430 and 440pt widths are included in gutter regression coverage.
- Equal quick action cards retain a 92pt minimum height while allowing content to grow with Dynamic Type. This avoids pinning a text-bearing control to a fixed height.
- Account selection uses `SafeAreaView` on all four edges inside its native modal.
- Account creation/edit and transaction creation/edit screens use `gestureEnabled: false` for their native modal routes. Users retain explicit Cancel/back controls, preventing a native swipe from silently discarding a draft during a financial operation. Read-only account/transaction detail routes retain native gestures. This option is iOS-only per Expo Router; Android navigation remains as before.
- All four primary tabs already render `ViraveBrandHeader`; history places it in the list header. Light/dark wordmark contrast and accessible tagline coverage remain tested in the existing brand-header suite.

### Accessibility and security limits

React Native text remains scalable by default and amount labels use fitting where a single-line monetary figure is required. This phase removes a fixed height from the home quick actions and keeps account choices wrap-capable. A source-level/Jest run cannot verify Apple's largest Dynamic Type categories, actual VoiceOver focus order, touch-target reach, system color contrast, screen rotation or native safe-area behavior. These require an iPhone build and hands-on accessibility review. Financial balance hiding and PIN masking were not weakened; no PIN value is used in accessibility labels.

The Expo Router stack uses native modal presentation. Swipe-to-dismiss is disabled for editable financial routes; destructive confirmations and PIN authorization remain explicit, scrollable React Native modal flows. The implementation does not claim that every iOS presentation or keyboard transition has been observed on a device.

### Phase iOS-03 validation

| Check | Result |
|---|---|
| TypeScript (`npx.cmd tsc --noEmit`) | **Passed** |
| Expo Lint (`npx.cmd expo lint`) | **Passed** |
| Jest (`npm.cmd test -- --runInBand`) | **Passed:** 33 suites, 155 tests |
| Expo dependency compatibility (`npx.cmd expo install --check`) | **Passed:** dependencies are up to date |
| Expo Doctor (`npx.cmd expo-doctor`) | **Passed:** 20/20 checks |
| Production/development config resolution | **Passed:** iOS IDs are `com.ranuelglennviray.virave` and `.dev`; Android IDs remain `com.ranuelglennviray.FinancialTracker` and `.dev`; EAS project ID unchanged |
| Android JavaScript export | **Passed:** Hermes bundle exported, 5.2 MB |
| iOS JavaScript export | **Passed:** Hermes bundle exported, 5.0 MB |
| `git diff --check` | **Passed** |

The new regression checks cover all requested representative widths, iOS-only interactive keyboard dismissal with Android behavior held at its prior setting, and the financial-form swipe-dismiss policy. Existing QuickCrypto, Keychain recovery, privacy, financial calculation, soft-delete, backup/restore and transaction suites all remain in the passing Jest run. Temporary export folders were removed after validation.

These checks do not compile or sign a native app and do not substitute for testing notch/Dynamic Island or home-indicator insets, native picker/modal layouts, real keyboard interactions, app lifecycle transitions, VoiceOver, or animation frame rate. No iOS native build, Android APK, membership, push, merge, signing, or release was initiated. Android identifiers, EAS identity, financial persistence and calculation code, and existing credentials remain unchanged.

**Release readiness after iOS-03:** Android source regression checks pass and the Android JS export succeeds. The scoped iPhone layout code is in place, but iOS is **not native-device ready for release** until an iOS development build is compiled and the iPhone validation above is completed. Existing Phase iOS-02 items (QuickCrypto/Nitro compilation, Keychain lifecycle, capture privacy, file protection, encrypted backup parity, iOS icon/compliance and distribution profile review) remain open.

### Additional documentation consulted

- [Expo SDK 58 documentation index](https://docs.expo.dev/versions/v58.0.0/)
- [Expo UI and native date/time picker platform support, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/ui/)
- [Expo Router stack options, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/router/stack/)
- [Safe Area Context, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/safe-area-context/)
- [React Native 0.88 ScrollView keyboard dismissal](https://reactnative.dev/docs/0.88/scrollview#keyboarddismissmode)

## Phase iOS-04 — Security and cross-platform backup validation

The detailed security architecture, threat model, findings, risk table, validation results and native test plan are in [VIRAVE_CROSS_PLATFORM_SECURITY_AUDIT.md](VIRAVE_CROSS_PLATFORM_SECURITY_AUDIT.md).

### Results and critical findings

- Retained the current encrypted backup wire format: `financialtracker-encrypted-backup` v1; database schema versions 4, 5 and 6; PBKDF2-HMAC-SHA256 at 600,000 iterations, 16-byte salt and 32-byte key; AES-256-GCM with 12-byte nonce, 16-byte authentication tag, and authenticated metadata. Expo SDK 58 documents combined sealed bytes as IV + ciphertext + tag. The legacy synthetic v4 fixture and its Node AES-GCM test double were aligned to this documented order. No production backup data or runtime backup implementation was changed.
- Added synthetic integration coverage for Bank/Current, E-Wallet/Savings, Physical Cash, openings, Add, Subtract, Transfer, revisions, voided history, archived and soft-deleted accounts, repeated restore, classification totals and monthly reporting. Duplicate IDs, invalid transaction references, malformed/unsupported envelopes and modified authentication tags are rejected. Restore failure remains transactional.
- Active synthetic totals are Current 105,000 + Savings 52,500 + Physical Cash 2,000 = Total 159,500 centavos. The January 2024 ledger summary preserves all historical opening/transaction rows, including archived and deleted ledger history, while active totals omit archived/deleted accounts.
- **High-risk residual:** if SecureStore returns no PIN credential, the startup bootstrap treats the installation as intentionally unconfigured and opens the app. It does not retain an independent “PIN expected” marker to tell intentional no-PIN mode from loss/removal of a credential while an existing SQLite database remains. The guarded iOS orphan gate handles the inverse state (credential exists, database absent), not this state. Do not claim a missing-credential scenario is PIN-protected; an upgrade-safe recovery policy requires a separate approved implementation decision.
- iOS SecureStore writes use Keychain `WHEN_UNLOCKED`; Expo SDK 58 documents same-bundle reinstall persistence and that this accessibility class can migrate on device restore. Existing credentials are guarded from automatic reset when database files exist. Native uninstall/reinstall, device migration and lock-state behavior remain untested.
- Expo SDK 58 documents `preventScreenCaptureAsync` on iOS for screenshot prevention from iOS 13 and recording prevention from iOS 11, and its iOS app-switcher protection API for background snapshots/interruption overlays. Virave calls those APIs through its existing preferences. This establishes API support, not physical-device performance, lifecycle-race, or external-camera protection.
- SQLite remains plaintext (not SQLCipher); the generated iOS file-protection class and backup-exclusion attributes are not explicitly configured or device-verified. CSV is plaintext. No SQLCipher migration or cloud sync was introduced.
- Current `npm audit --json`: 22 moderate, 0 high, 0 critical. `npm audit --omit=dev --json`: 20 moderate, 0 high, 0 critical; npm still returns Expo fingerprint/CLI and Jest-related nodes in that graph, so this count is not a direct runtime-bundle reachability result. No dependency updates were made.

### Phase iOS-04 validation

| Check | Result |
|---|---|
| TypeScript (`npx.cmd tsc --noEmit`) | **Passed** |
| Expo Lint (`npx.cmd expo lint`) | **Passed** |
| Full Jest (`npx.cmd jest --runInBand`) | **Passed:** 33 suites, 158 tests (3 additional tests beyond Phase iOS-03) |
| Expo SDK dependency check (`npx.cmd expo install --check`) | **Passed:** dependencies are up to date |
| Expo Doctor (`npx.cmd expo-doctor`) | **Passed:** 20/20 checks |
| Android JavaScript export | **Passed:** Hermes bundle, 5.2 MB; no APK/native build generated |
| iOS JavaScript export | **Passed:** Hermes bundle, 5.0 MB; no native build generated |
| Full npm audit / omit-dev audit | **22 / 20 moderate; zero high or critical** |
| Expo Crypto native, Nitro/QuickCrypto, Keychain, file protection, capture and device lifecycle | **Not verified:** require native build and iOS device/simulator; no device testing claimed |

The Android app identifier remains `com.ranuelglennviray.FinancialTracker` (development `.dev`); EAS project identity and signing credentials were not changed. No build, push, merge, membership purchase, or release was initiated. Temporary JS export directories were removed after inspection.

**Historical Phase iOS-04 readiness:** Android JS/export and shared automated regressions passed. iOS remained **not release ready** pending native compilation/device testing, missing-PIN policy, and SQLite file-protection/backup review. Phase iOS-04.1 was subsequently authorized and supersedes its wait status; see the remediation report below.

### Additional iOS-04 documentation

- [Expo Crypto AES combined representation, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/crypto/)
- [Expo SecureStore Keychain lifecycle and accessibility, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/)
- [Expo ScreenCapture platform behavior, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/screen-capture/)
- [Expo SQLite iOS/Android support, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/)
- [GitHub Advisory — glob](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4)
- [GitHub Advisory — minimatch globparts](https://github.com/advisories/GHSA-g3hv-75wg-m249)
- [GitHub Advisory — minimatch escape](https://github.com/advisories/GHSA-c859-jr93-m5j4)

## Phase iOS-04.1 — Security hardening and release blocker remediation

See [VIRAVE_SECURITY_REMEDIATION_REPORT.md](VIRAVE_SECURITY_REMEDIATION_REPORT.md) for the PIN state marker and fail-closed bootstrap, encrypted-backup and destructive-reset recovery, lifecycle commit guard, iOS file protection and OS-backup assessment, Android release finding, dependency advisory triage, risk classifications, validation and next steps.

**Current readiness:** Phase iOS-05 configuration and branding are now in place and full source checks pass. The published Android `v1.2.0-beta.1` tag still has the missing-credential bypass and is unchanged. iOS remains **not release ready** pending native build/device verification, observed data-protection and backup attributes, cryptographic/Keychain lifecycle tests, export-compliance classification, and the required iPhone UX/security sweep. See [VIRAVE_IOS_NATIVE_CONFIGURATION_REPORT.md](VIRAVE_IOS_NATIVE_CONFIGURATION_REPORT.md). No native build, APK, signing action, push, merge, membership purchase, or release was performed. Wait for approval before Phase iOS-06.
