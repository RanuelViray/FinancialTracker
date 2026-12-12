# Virave — Phase iOS-05 Native iOS Configuration and Branding Report

**Date:** 2026-12-12 (Asia/Manila)
**Branch:** `feature/ios-support`
**Application release baseline:** `v1.2.0-beta.1`, source commit `d19e657`
**Scope:** iOS identity, icon/splash assets, OS minimum and build profiles, privacy declarations, Info.plist, file protection and backup policy, encryption export compliance, migration safety, and Android security patch plan.

## Executive summary

Virave's dynamic Expo configuration now resolves separate production and development iOS IDs and six dedicated 1024-square icon assets (light, dark, tinted for both variants). The native iOS splash uses the same V-wallet source, sizing, and deep forest background as the opening sequence. Android's existing icons, package IDs, splash defaults, signing setup, and EAS Android profiles are preserved.

The configured iOS minimum is **iOS 16.4**, which matches both Expo SDK 58's supported baseline and the installed `react-native-quick-crypto` config plugin's iOS deployment floor. Expo SDK 58 documents **Xcode 26.4 or newer**. The added EAS profiles select the `sdk-58` image alias; Expo's current image table maps that alias to an Xcode 27.1 image. The project remains portrait-oriented and iPhone-only (`supportsTablet: false`). The smallest supported hardware is any iPhone able to run iOS 16.4; no physical iPhone or simulator model was tested.

The app's default data protection is explicitly set to Apple's `NSFileProtectionCompleteUntilFirstUserAuthentication`. This protects app files at rest until the first unlock after boot, and remains available while the device is subsequently locked. The live SQLite database and sidecars remain eligible for system device backups; they are not excluded. This avoids silently discarding the user's only local database, while the PIN-state bootstrap still blocks access if a restored database and its Keychain state do not match. Device-level file attributes, backup restore behavior, and Keychain migration remain unverified until a native build is run on Apple hardware.

**Readiness:** Expo config and static assets resolve and pass the automated checks below. This is not native iOS release readiness. No generated native project, signed build, Apple identifier registration, provisioning profile, or App Store compliance declaration was created.

## iOS identity and supported device range

| Variant | Display name | Bundle identifier | Icon family | App URL scheme |
|---|---|---|---|---|
| Production | Virave | `com.ranuelglennviray.virave` | Production light/dark/tinted | `financialtracker` |
| Development | Virave DEV | `com.ranuelglennviray.virave.dev` | Development light/dark/tinted | `financialtracker-dev` |

Resolved Android identifiers remain `com.ranuelglennviray.FinancialTracker` and `com.ranuelglennviray.FinancialTracker.dev`. EAS project ID remains `bbf9f72d-e25c-41c3-aa19-d5448e730214`. Identifiers have **not** been registered with Apple.

SDK 58's minimum OS is iOS 16.4 and its minimum Xcode is 26.4. The installed QuickCrypto iOS config plugin independently floors the Podfile and Xcode project to iOS 16.4; there is no higher iOS floor from the reviewed native dependency configuration. SDK 58 targets React Native 0.88 and React 19.3. This React Native release uses the New Architecture; QuickCrypto uses Nitro Modules and its generated native registration, so those components need an actual CocoaPods/Xcode compile before release.

Expo configuration remains portrait-only. Tablet support is explicitly disabled, so this phase targets iPhones that can run iOS 16.4 or newer. The precise oldest supported iPhone model is not guaranteed by the source configuration and should be confirmed against Apple's current OS compatibility list when setting a public support statement. No iPad-specific claims are made.

## iOS icons

New files under `assets/branding/ios/`:

| Asset | Appearance / variant |
|---|---|
| `virave-ios-icon.png` | Production light |
| `virave-ios-icon-dark.png` | Production dark |
| `virave-ios-icon-tinted.png` | Production tinted monochrome |
| `virave-ios-icon-dev.png` | Development light |
| `virave-ios-icon-dev-dark.png` | Development dark |
| `virave-ios-icon-dev-tinted.png` | Development tinted monochrome |

Each PNG is 1024 × 1024, square, fully opaque, and has a square canvas with no manually rounded outer corners. The color variants are deterministic composites of the existing approved `virave-splash-symbol.png` transparent V-wallet artwork over the Virave deep forest palette. The tinted variant uses the existing monochrome V-wallet artwork. No wordmark or tagline is embedded. Production uses `#061B13`/`#0E1410`; development uses visibly distinct forest backgrounds `#14532D`/`#09271B`. iOS applies its own icon masking and system appearance treatment.

The existing Android icon, adaptive foreground/background, and monochrome launcher assets were not edited. `app.config.ts` selects the correct iOS variant object. Expo SDK 58 documents `ios.icon.light`, `dark`, and `tinted`; native Home Screen rendering and small-size legibility remain to be checked on device.

## Native splash and Signature Flow handoff

The iOS-specific `expo-splash-screen` settings use `virave-splash-symbol.png`, `#061B13`, `contain`, and 144 points. The global options used by Android were left intact. The native mark is the same asset used at the opening frame of `BrandOpeningAnimation`, whose frame is capped at 144 points; the app background also uses `#061B13`. The existing reduced-motion path remains unchanged. No extra wordmark/tagline transition or financial data is introduced on the native splash.

Expo warns that a development build may not reproduce all final launch-screen behavior; release-like native launch validation is required to confirm image scaling, dark-mode launch, white-flash absence, and timing between the native splash and Signature Flow. No iOS build was made in this phase.

## Info.plist, permissions, orientation, and lifecycle

- Orientation remains portrait.
- `UIFileSharingEnabled` and `LSSupportsOpeningDocumentsInPlace` are explicitly `false`. The app's Documents directory is not exposed as a user-browsable Files share. The system document picker can still select user-authorized external provider files, and `expo-sharing` still presents the system share sheet.
- No camera, microphone, contacts, photos, location, Bluetooth, notification, or Face ID permissions are requested by the reviewed app flows. No purpose strings were added. SecureStore uses Keychain without biometric authentication.
- System appearance remains automatic. Status bar behavior remains in the existing React Native `StatusBar` component; it is not overridden by an Info.plist appearance setting.
- The existing app lifecycle, app-switcher cover, screen-capture preferences, and PIN lock policy were retained. This phase adds no background mode, URL query scheme, tracking domain, or analytics service.
- File import is user initiated through `UIDocumentPicker`; it does not need photo-library permission. Picker cancellation, iCloud/File Provider access, share completion, and native lifecycle behavior still need device tests.

## Apple privacy manifests

The installed dependency tree was searched for `PrivacyInfo.xcprivacy` files and their contents were inspected. Manifests are present in Expo Constants, Expo Device, Expo FileSystem, Expo System UI, React Native core/react timing/cxxreact, and React Native's bundled Boost, glog, and Folly pod sources. They report empty collected-data arrays and no tracking; their required-reason API entries include the SDK-specific UserDefaults, system boot time, file timestamp, and disk-space reasons declared by those vendors.

The app config now generates an app-level privacy manifest with `NSPrivacyTracking = false`, an empty tracking-domain list, an empty collected-data list, and no app-target required-reason API entries. This reflects the reviewed app behavior: the finance data stays in the local SQLite database, no analytics/tracking SDK or app backend is present, and data leaves the device only when the user explicitly shares or exports it. The app's declaration does not replace vendor manifests. Expo SQLite, SecureStore, QuickCrypto, Nitro, Reanimated, and other native package trees did not contain separate manifest files in the inspected `node_modules` snapshot; this does not by itself prove that a manifest is required or missing for each component.

The installed package manifests and React Native/Expo dependency graph still must be verified inside the generated `.app`/archive. Xcode's privacy report should confirm that all required-reason declarations from static pods and frameworks are bundled and that no package is missing a required manifest or signature. App Store Connect privacy labels must be completed from the final native privacy report and release data flows; no claim is made that the package-level scan substitutes for that report.

## File protection and local file handling

Expo SQLite SDK 58 places its default iOS database directory at the app's `Documents/SQLite` path. The Expo SQLite config plugin has no data-protection option. The app now sets Apple's supported `com.apple.developer.default-data-protection` entitlement to `NSFileProtectionCompleteUntilFirstUserAuthentication`. Apple documents this as the default class for app files when no other class is specified: encrypted on disk and unavailable until the device's first unlock after boot, then accessible while the device is subsequently locked.

This class is intentionally selected for SQLite, WAL/SHM/journal files, SecureStore-adjacent app state, and app-owned cache/export temporary files unless an SDK overrides an individual file. `NSFileProtectionComplete` would be stronger while locked, but the app retains an open SQLite provider across background transitions and does not implement Apple's protected-data callbacks to close/reopen it. Selecting Complete before those lifecycle changes risks SQLite I/O failures and data corruption. No SQLCipher or application-level database migration was introduced.

The configured entitlement expresses the intended default; the actual class on `financialtracker.db`, `-wal`, `-shm`, rollback journal, cache files, and files recreated during restore must be inspected in a native container. Expo/SQLite may create or replace sidecars in ways that require reapplying or verifying file attributes. Therefore file-protection enforcement remains **unverified on device**.

Encrypted backups and CSV exports are written to temporary app cache and shared only on user action. The cache is not the user's durable backup location; exported CSV is plaintext. Files copied to a provider or another app are outside Virave's file-protection boundary. The document picker copy is deleted by the existing recovery/import code after reading when possible.

## iCloud/device backup policy and restore safety

The live SQLite database remains eligible for iCloud device backups and encrypted computer backups. No `NSURLIsExcludedFromBackupKey` attribute or iCloud Drive entitlement was added. Apple states that app data is included in device backup by default, and files in the Documents folder participate in backup. Keeping the local ledger included avoids silently discarding the user's only copy. `UIFileSharingEnabled = false` prevents direct Files browsing of Documents but does **not** exclude the directory from device backup.

The app does not use CloudKit/iCloud Drive synchronization; this policy is only the OS device-backup path. The supported portable export remains the user's separate passphrase-protected AES-256-GCM backup. No cloud account or mandatory sync was introduced.

SecureStore credentials use iOS Keychain `WHEN_UNLOCKED`. Expo documents that this accessibility class can migrate in device restore; actual behavior depends on the restore path and has not been tested here. After restore:

- a database and PIN credential with an `enabled` marker require the PIN;
- an existing database with missing marker/credential enters guarded recovery;
- an enabled marker with missing credential enters guarded recovery;
- only an explicit `disabled` marker and absent verifier opens no-PIN mode.

The recovery screen offers validated encrypted-backup replacement and a typed destructive reset, and does not open financial screens while the state is ambiguous. Older installs created before the marker cannot distinguish intentional no-PIN use from credential loss; see the migration table below. Users need a separate encrypted backup to recover those records safely if authentication state is ambiguous.

## Encryption export compliance

Virave uses standard cryptographic algorithms for a PIN verifier and user-controlled backups: PBKDF2-HMAC-SHA256 and AES-256-GCM, with native QuickCrypto/Nitro available for PBKDF2 and Expo Crypto for AES-GCM. Apple's rules require an export-compliance determination when an app uses encryption, including standard algorithms and Apple OS cryptography.

`ITSAppUsesNonExemptEncryption` remains **unset**. This phase does not conclude that all implementations and third-party cryptographic code qualify for a specific exemption and does not supply user/account-holder authorization for a declaration. Before TestFlight/App Store upload, the Apple account holder/developer must classify the actual algorithms, QuickCrypto/OpenSSL contents and usage under current Apple/BIS questions, answer App Store Connect, and provide documentation or an exemption declaration as applicable. Do not set the value to `false` until that review establishes it.

## EAS iOS profiles

Added or extended the following profiles in `eas.json`. They select the SDK-matched `sdk-58` macOS/Xcode image and do not initiate a build:

| Profile | Purpose | Signing/distribution status |
|---|---|---|
| `development` | Existing dev-client profile, now explicitly iOS `sdk-58` | Internal physical-device distribution when invoked; requires Apple signing setup |
| `ios-simulator` | Development client for iOS Simulator (`simulator: true`) | Simulator artifact, no physical-device provisioning |
| `ios-internal` | Development client for internal physical iPhones | Internal/ad hoc signing; Apple membership and device provisioning needed for normal distribution |
| `ios-production` | Future production/TestFlight/App Store archive | Store distribution; signing and App Store Connect required |

The existing `preview`, `personal-release`, `production`, Android APK settings, remote app-version source, and Android build behavior were not changed. No credentials were generated or inspected. The `sdk-58` image alias currently maps to an Expo macOS Tahoe image with Xcode 27.1; Expo SDK 58's minimum supported Xcode remains 26.4.

## Distribution options and cost

Prices and limits below were checked against Apple and Expo's published pages on **December 12, 2026**. Taxes and regional pricing can vary.

| Route | Cost and requirements | What it supports / limits |
|---|---|---|
| EAS iOS development build | Expo Free plan lists up to 15 iOS builds per month at low priority. A free Expo account is enough for Expo Build. | Works from this Windows machine through Expo's macOS cloud builder. A simulator artifact does not need physical-device provisioning; installing a signed build on a physical iPhone requires Apple signing and membership. |
| Free Xcode personal-device testing | $0 Apple Developer account and Xcode; requires a Mac and a personally owned iPhone. | App IDs, devices, and provisioning are limited; profiles expire after 7 days, so the app must be rebuilt/reinstalled periodically. The current development build depends on native modules and cannot be validated in Expo Go alone. Windows cannot run Xcode or local iOS Simulator. |
| Ad hoc internal distribution | Apple Developer Program: US$99/year; requires registered device identifiers and provisioning. Expo Free may cover the cloud build within its monthly quota. | Installs to a finite set of registered devices. Suitable for a small internal group, not broad public beta distribution. |
| TestFlight | Apple Developer Program: US$99/year; Expo Free can cover eligible low-priority builds within quota. | Apple's beta distribution/review flow; external testers require Apple's TestFlight review. Up to 10,000 external testers per Apple's current program materials. |
| App Store | Apple Developer Program: US$99/year; Expo build service can remain on Free within quota, otherwise optional Expo paid plans/usage charges apply. | Public App Store release after Apple review. Membership is required; enrollment and export-compliance/privacy declarations remain developer/account-holder tasks. |
| PWA / web app, separate from iOS app | Can be $0 with free hosting and a free subdomain; custom domain or paid hosting is optional. No Apple Developer membership or App Store submission. | Safari users can add the site to Home Screen. This is a separate web implementation/deployment: it does not provide native Keychain, native screen-capture controls, iOS permission lifecycle, or the same local SQLite/QuickCrypto implementation. Revalidate storage, offline behavior, encryption, backups, and web threat model. The current project is configured with Expo web server output and is not yet a production PWA. |

**Windows decision:** EAS cloud builds provide a path to compile from Windows without a local Mac, but they do not remove Apple's membership requirement for normal signed iPhone ad hoc, TestFlight, or App Store distribution. Free Xcode testing is possible only with macOS hardware. Neither route was initiated, and no Apple or Expo plan was purchased.

## Legacy authentication migration review

| Upgrade/restore state | Current fail-closed behavior | User impact/action |
|---|---|---|
| Existing user with valid PIN credential and database, no new marker | PIN is required; successful verification records `enabled` | Normal unlock, then state is migrated |
| Existing user who intentionally disabled PIN before marker existed, database remains | Cannot prove intent; recovery gate appears | Restore a retained encrypted backup and set a new PIN, or explicitly reset; no automatic deletion or bypass |
| Existing database with lost/corrupt credential or marker | Recovery gate | Same recovery workflow; database is never mounted to infer PIN state |
| Interrupted setup/removal with credential present | PIN is required | Successful validation commits `enabled` |
| Interrupted setup/removal with verifier absent | Recovery gate | Restore validated backup or explicitly reset |
| Fresh installation with no database, verifier, or marker | Writes `disabled` before opening the database | Enters optional no-PIN mode intentionally |
| Encrypted backup restoration in recovery | Passphrase validates only selected backup; user types `REPLACE` and sets a new PIN | Replaces financial tables transactionally; current local records are not displayed or used as authorization |

The marker cannot safely be inferred retroactively for pre-iOS-04.1 no-PIN installs. The implementation deliberately does not weaken the gate or delete records to ease migration. A rollout must explain that affected users need an existing encrypted backup/passphrase or must choose a destructive local reset. This UX is a release blocker until product/developer approval and migration communications are ready.

## Isolated Android v1.2.1-beta.1 security patch plan

The published Android `v1.2.0-beta.1` tag contains the missing-PIN bypass: a missing SecureStore verifier is treated as intentional no-PIN mode even when the financial database remains. This branch has the shared fail-closed remediation but is uncommitted; **there are no remediation commit hashes to cherry-pick yet**. Do not merge the complete iOS branch into `master`.

For a future isolated Android patch, branch from the exact Android release line and port only the shared security correction and needed recovery UI/services/tests:

- `src/app/_layout.tsx` — stop mounting financial routes for ambiguous state;
- `src/services/local-pin.ts` and new `src/services/pin-bootstrap-state.ts` — variant-scoped marker and interrupted transition handling;
- `src/services/financial-database-files.ts` — database/sidecar existence checks;
- `src/components/AuthenticationRecoveryGate.tsx` and `src/services/application-recovery.ts` — encrypted restore and typed full reset;
- `src/services/__tests__/pin-bootstrap-state-test.ts`, `local-pin-test.ts`, `application-recovery-test.ts`, and `src/components/__tests__/authentication-recovery-gate-test.tsx` — migration and recovery regression coverage.

Required upgrade checks: valid old PIN + existing DB, intentional legacy no-PIN + DB (must remain gated), absent/lost/corrupt verifier, half-written marker/credential, interrupted restore, backup restored twice, app uninstall/reinstall, production/development storage namespace, and recovery failure. Keep `com.ranuelglennviray.FinancialTracker`, the existing signing certificate/keystore, SQLite schema and financial invariants unchanged. The future patch must use a higher Android `versionCode` and version name `1.2.1-beta.1`; the existing `personal-release` EAS profile already produces the production-variant internal APK. Verify installation as an in-place signed upgrade from `v1.2.0-beta.1`, preserve user DB bytes before/after valid-PIN upgrade, and test the legacy no-PIN recovery notice. Build/sign/publish only after separate approval. No Android APK or patch branch was created in this phase.

## Validation and changed files

The configuration and branding tests verify the resolved production/development bundle IDs, icons, default data protection entitlement, app-level privacy manifest, Info.plist file sharing values, splash options, EAS profile intent, Android package IDs, and icon PNG dimensions. Existing iOS-04.1 state-machine tests cover the legacy marker migration and fail-closed recovery scenarios.

Final Phase iOS-05 validation results:

| Check | Result |
|---|---|
| TypeScript | **Passed:** `npx.cmd tsc --noEmit` |
| Expo Lint | **Passed:** `npx.cmd expo lint` |
| Full Jest | **Passed:** 36 suites, 177 tests |
| Expo SDK dependency check / Expo Doctor | **Passed:** dependencies up to date; 20/20 checks |
| Android/iOS JS exports | **Passed:** Android Hermes 5.2 MB; iOS Hermes 5.0 MB; not native builds |
| Production/development Expo config | **Passed:** both bundle IDs, iOS 16.4, icon variants, entitlement, app privacy values and Android IDs/EAS project identity resolved as intended |
| EAS profile JSON | **Passed:** simulator, internal, and store profiles resolve their declared inheritance/distribution settings; no EAS build submitted |
| Icon assets | **Passed:** all six files are opaque 1024 × 1024 PNGs |
| `git diff --check` | **Passed** (one Git line-ending warning for a synthetic backup fixture) |
| Native iOS compile, signing, generated privacy report, device file/backup tests | Not run in this phase |

Changed configuration/assets are `app.config.ts`, `app.json`, `eas.json`, `assets/branding/ios/*.png`, and `src/utils/__tests__/app-variant-test.ts`, plus this report and updates to the previous audit documents. No dependency was installed or upgraded. No native `ios/` or `android/` project was generated. The previous audit and Phase iOS-04.1 recovery implementations remain in place.

## Native verification still required

1. Create an approved EAS iOS development build and verify the selected image, CocoaPods, New Architecture, Nitro/QuickCrypto, Reanimated/Worklets, SQLite, and app launch.
2. Inspect the `.app` Info.plist, entitlements, `PrivacyInfo.xcprivacy` files, Xcode privacy report, icons in light/dark/tinted Home Screen modes, and actual Xcode deployment target.
3. On a physical iPhone with iOS 16.4 or newer, inspect file protection for the SQLite database and WAL/SHM/journal plus cache files before/after lock, restart, restore, and DB replacement.
4. Verify iCloud and encrypted computer backup/restore with valid PIN, no-PIN marker, missing Keychain item, same-device restore and new-device migration. Confirm no silent restore bypass and verify manual encrypted-backup recovery.
5. Check the native splash/signature transition, dark-mode launch, no white frame, reduced motion, Dynamic Island/notch, home indicator, VoiceOver, Dynamic Type, document picker, and share sheet.
6. Complete Apple's export-compliance and App Store privacy-label workflow with the developer/account holder before TestFlight or release.

**Release readiness:** iOS configuration and branding are ready for review and a future development build. The application is **not native-build or TestFlight ready** until native verification above succeeds and export compliance/migration communication are resolved. The published Android tag remains unchanged and still requires its separate security patch. No native build, APK, paid action, signing, push, merge, or release occurred. Stop here and wait for approval before Phase iOS-06.

## Official references

- [Expo SDK 58 reference: minimum OS and Xcode](https://docs.expo.dev/versions/v58.0.0/)
- [Expo SDK 58 app config: iOS icon variants, deployment target, privacy manifests](https://docs.expo.dev/versions/v58.0.0/config/app/)
- [Expo SDK 58 SplashScreen config plugin](https://docs.expo.dev/versions/v58.0.0/sdk/splash-screen/)
- [Expo SDK 58 SQLite database directory](https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/)
- [Expo SDK 58 FileSystem iOS sharing config](https://docs.expo.dev/versions/v58.0.0/sdk/filesystem/)
- [Expo EAS build profiles](https://docs.expo.dev/build/eas-json/)
- [Expo EAS iOS simulator profile](https://docs.expo.dev/build-reference/simulators/)
- [Expo EAS build images](https://docs.expo.dev/build-reference/infrastructure/)
- [Apple: Encrypting your app's files](https://developer.apple.com/documentation/uikit/encrypting-your-app-s-files)
- [Apple: Default data protection entitlement](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.default-data-protection)
- [Apple: iCloud Backup contents](https://support.apple.com/en-us/108770)
- [Apple: Filesystem backup behavior](https://developer.apple.com/documentation/foundation/using-the-file-system-effectively)
- [Apple: Exclude files from backup](https://developer.apple.com/documentation/foundation/urlresourcekey/isexcludedfrombackupkey)
- [Apple: Privacy manifest files](https://developer.apple.com/documentation/bundleresources/privacy-manifest-files)
- [Apple: Required-reason API declarations](https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api)
- [Apple: Third-party SDK privacy manifests and signatures](https://developer.apple.com/support/third-party-SDK-requirements/)
- [Apple: Export compliance overview](https://developer.apple.com/help/app-store-connect/manage-app-information/overview-of-export-compliance)
- [Apple: `ITSAppUsesNonExemptEncryption`](https://developer.apple.com/documentation/bundleresources/information-property-list/itsappusesnonexemptencryption)
- [Apple Developer Program membership and pricing](https://developer.apple.com/programs/)
- [Apple: free Personal Team provisioning limits](https://developer.apple.com/help/account/basics/about-your-developer-account)
- [Apple: distribution methods](https://developer.apple.com/documentation/xcode/distribution)
- [Apple: add a web app to the iPhone Home Screen](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html)
- [Expo Services pricing and included builds](https://expo.dev/pricing)
- [Expo: EAS Build setup and Apple membership requirement](https://docs.expo.dev/build/setup/)
