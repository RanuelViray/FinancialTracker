# Virave — Phase iOS-06A / iOS-06A.1 Simulator Build Report

**Date:** 2026-12-12
**Branch:** `feature/ios-support`
**Base/release:** `d19e657` (`v1.2.0-beta.1`)
**Expo SDK:** 58 (`expo@58.1.3`), React Native `0.88.2`

## Executive result

Phase iOS-06A.1 completed a free EAS cloud iOS Simulator build using `ios-simulator-standalone`. The build **finished successfully**. EAS's supported account-usage query verified Free-plan iOS usage at 0/15 before submission and 1/15 after completion, with zero overage. This confirms cloud compilation is separate from the remote simulator service.

The project account's Expo Simulators availability remains `available: false`, so no remote simulator session or runtime UI test was performed. The build produced an app archive and Xcode log; details and native target results follow. No Android build/release, financial data, signing credentials, push, or merge was changed or initiated.

## Repository and prior audit review

Reviewed the existing iOS compatibility, cross-platform security, security remediation, and native configuration audits. The active branch remains `feature/ios-support` at `d19e657`; the published tag resolves to the same commit. The working tree already contains uncommitted implementation from earlier authorized iOS phases. That work was preserved, and no merge, push, or switch to `master` occurred.

No `ios/` or `android/` native project exists in the workspace. No local prebuild was run; Expo CNG remains the project workflow.

## Existing simulator profile

`eas.json` contains an `ios-simulator` profile that extends `development`:

- `ios.simulator: true`, on the `sdk-58` build image.
- Inherits `developmentClient: true`, development variant branding, and internal distribution from `development`.
- A simulator-targeted EAS build does not require physical-device provisioning or Apple distribution credentials, according to Expo's simulator build documentation. The Xcode log shows an ad hoc simulator code signature (`codesign --sign -`), not an Apple distribution certificate or provisioning profile.
- App config includes the QuickCrypto, SQLite, SecureStore, Sharing, SplashScreen, and Router plugins, with the installed native packages for Nitro, Reanimated/Worklets, ScreenCapture, FileSystem, and DocumentPicker. The iOS variant selects the development iOS icon set and the shared Virave splash.

**Preference gap resolved in Phase iOS-06A.1:** the new standalone profile below avoids the dev client and Metro dependency for app startup.

### Phase iOS-06A.1 standalone profile

Added `ios-simulator-standalone`, which extends `ios-simulator` and explicitly sets `developmentClient: false`, `ios.simulator: true`, and image `sdk-58`. EAS CLI's documented read-only config resolution succeeded with:

```powershell
npx.cmd --yes eas-cli@latest config --platform ios --profile ios-simulator-standalone --json --non-interactive
```

The resolved profile has `developmentClient: false`, `distribution: internal` (inherited), and `simulator: true`. It resolves to development bundle ID `com.ranuelglennviray.virave.dev`, iOS 16.4, the development iOS icon variants, and the configured Virave splash. The build artifact contains `ViraveDEV.app/main.jsbundle`, confirming the JavaScript bundle is embedded; no Metro server is needed to load the initial app bundle.

The Android build profile entries in `eas.json` were not changed.

## Account, quota, and cost gate

The project is linked to the existing Expo account `ranuelglennviray` and EAS project ID `bbf9f72d-e25c-41c3-aa19-d5448e730214`.

| Item | Verified result |
|---|---|
| `eas whoami` | Authenticated account check succeeded; no credentials were printed in this report. |
| `eas account:usage` before build | **Free plan:** iOS builds 0/15; overage $0. |
| `eas simulator:availability --json --non-interactive` | **`available: false`** for the linked project account. This is an Expo-documented read-only check and did not start a session or consume simulator minutes. |
| `eas account:usage` after build | **Free plan:** iOS builds 1/15 (6%); total builds 9/30; overage count 0 and estimated total $0. |
| Remote iOS Simulator | **Unavailable on the linked account as configured.** Expo documents simulator access on paid plans; its current Starter plan is US$19/month. The pricing page lists 60 simulator minutes/month included until 2027 for paid tiers, subject to current plan details. Enabling this route requires paid-plan authorization. |
| Apple Developer Program | Not required for this simulator build. No Apple membership was purchased or provisioning profile registered. |

The Free plan build allowance and paid-plan Expo Simulators entitlement are separate. The build used one of the existing 15 monthly Free iOS builds and added no overage. No remote simulator session was started.

## Native compilation and dependency status

**Native compilation passed.** Build `a80af13b-57b9-4f35-82e0-a3578f5ce575` finished on 2026-12-12 with status `FINISHED`, profile `ios-simulator-standalone`, SDK 58, and bundle ID `com.ranuelglennviray.virave.dev`. Xcode's log ends with `BUILD SUCCEEDED`; parsing found zero compiler errors.

| Native target group | Xcode result |
|---|---|
| QuickCrypto and Nitro Modules | `QuickCrypto` and `NitroModules` targets compiled for simulator architectures; no compiler errors. |
| SQLite and SecureStore | `ExpoSQLite` and `ExpoSecureStore` Swift targets compiled; no compiler errors. |
| Reanimated / Signature Flow dependencies | `RNReanimated`, `RNWorklets`, and Expo Worklets targets compiled/linked; no compiler errors. |
| ScreenCapture, DocumentPicker, Sharing, SplashScreen, Router | `ExpoScreenCapture`, `ExpoDocumentPicker`, `ExpoSharing`, `ExpoSplashScreen`, and `ExpoRouter` native targets compiled/linked; no compiler errors. |
| FileSystem | `ExpoFileSystem` XCFramework selection/integration succeeded and the framework is present in the app bundle. Its source was provided as a prebuilt XCFramework, so this job did not compile its Swift source. |
| Navigation/runtime support | Gesture Handler, React Native Screens, Expo Modules Core/JSI, Hermes, and React Native dependencies built as part of the app target. |

### Build warnings

The Xcode log contains **3,081 warning lines / 884 distinct warning texts**, largely repeated across architectures and dependency build phases. No warnings were fatal. Representative groups include:

- Third-party C/C++ nullability and deprecated API warnings in React Native, Expo FileSystem, Reanimated, and Screens headers/sources.
- `react-native-quick-base64`/simdutf documentation-parameter and unused-function warnings.
- `libtool` “object has no symbols” notices for empty/conditional objects, including QuickCrypto's C++ bridge and Nitro's old-architecture object.
- C++ designated-initializer order warnings in Safe Area Context and Gesture Handler.
- The Expo Modules JSI `-undefined dynamic_lookup` linker deprecation and an Expo Dev Launcher script-phase output warning.

No compilation blocker was found, so no dependency or security implementation was changed to address warnings.

### Built app configuration inspection

The downloaded 37.31 MiB compressed tarball contains `ViraveDEV.app`, `Assets.car`, `SplashScreen` launch storyboard metadata, `PrivacyInfo.xcprivacy`, and the embedded `main.jsbundle`. The built Info.plist reports:

| Key | Built value |
|---|---|
| `CFBundleIdentifier` | `com.ranuelglennviray.virave.dev` |
| `MinimumOSVersion` | `16.4` |
| `CFBundleName` | `ViraveDEV` |
| `UIFileSharingEnabled` / `LSSupportsOpeningDocumentsInPlace` | `false` / `false` |
| `UILaunchStoryboardName` | `SplashScreen` |
| `ITSAppUsesNonExemptEncryption` | Unset; EAS warned that App Store Connect needs a manual export-compliance answer before store testing. |

The app privacy manifest has tracking disabled and no collected-data declarations. Its generated required-reason API declarations cover UserDefaults (`CA92.1`), system boot time (`35F9.1`), and file timestamps (`C617.1`); third-party privacy manifests are present in the app/framework bundle.

The default-data-protection entitlement is present in Expo config, but actual database, WAL/SHM/journal file attributes are not established by this simulator compile. The simulator app is ad hoc signed by Xcode and has no embedded provisioning profile; the entitlement blob was not extracted from the signature. Keep real file protection and OS backup behavior marked unverified until device/container tests.

Physical-device-only requirements remain pending: Keychain persistence and hardware-backed security, SecureStore accessibility during lock/reboot/restore, actual SQLite/WAL/SHM/journal file attributes, system backup/restore, screen-recording behavior, and physical application lifecycle behavior.

## Remote simulator availability and test scope

Expo's official remote simulator service can run on Expo-hosted macOS and be controlled from Windows through EAS CLI and a browser preview. This would provide simulator testing without a local Mac, but the linked account still reports `available: false` for that service. No session was started. No app screens, Signature Flow animation, PIN setup/authentication/recovery, financial operations, backup/restore, CSV sharing, light/dark appearance, or simulated lifecycle behavior were exercised.

Even after remote access is approved, simulator behavior will not substitute for iPhone testing. In particular, iOS Keychain persistence, real device protection classes, system backup/restore, hardware-backed security, and physical interruption/screenshot behavior must remain marked pending until tested on hardware.

## Automated validation

Checks run against the current worktree after the cost gate:

| Check | Result |
|---|---|
| `npx.cmd tsc --noEmit` | **Passed** |
| `npx.cmd expo lint` | **Passed** |
| `npx.cmd jest --runInBand` | **Passed:** 36 suites, 177 tests |
| `npx.cmd expo install --check` | **Passed:** dependencies up to date (run with network access after the sandbox denied registry access) |
| `npx.cmd expo-doctor` | **Passed:** 20/20 checks |
| Android JS export | **Passed:** Hermes bundle, 5.2 MB; not an APK/native build |
| iOS JS export | **Passed:** Hermes bundle, 5.0 MB; not a native build |
| `git diff --check` | **Passed:** Git reports a line-ending conversion warning for the existing synthetic backup fixture |
| EAS standalone simulator profile | **Passed:** resolved with `developmentClient: false`, `simulator: true`, SDK image `sdk-58`; Android profiles preserved |
| Account Free iOS quota | **Verified and used:** 0/15 before, 1/15 after; zero overage |
| EAS simulator entitlement | **Read-only result:** `available: false`; remote session plan gate only |
| EAS native simulator build | **Passed:** `a80af13b-57b9-4f35-82e0-a3578f5ce575`; Xcode `BUILD SUCCEEDED`; zero compiler errors |
| EAS build details | [View build](https://expo.dev/accounts/ranuelglennviray/projects/FinancialTracker/builds/a80af13b-57b9-4f35-82e0-a3578f5ce575) |
| Artifact URL | [Download iOS Simulator app archive](https://expo.dev/artifacts/eas/mhJBJ1-P1jshyBgWTtIu6AxGXaJpSA2UTR6vo6C5OQk.tar.gz) |
| Artifact size | **39,121,350 bytes** (37.31 MiB compressed `.tar.gz`) |
| Artifact SHA-256 | `85c082e560df7cf2c012546cf6dbc44db7da917cb6e3c963388070e908ee5663` (computed from the downloaded archive in the local temp directory) |
| Artifact expiration | **2026-12-26 13:29:41 UTC** (EAS build record; download link is time-limited) |
| Xcode warnings | **3,081 warning lines / 884 distinct warning texts**, non-fatal; representative groups listed above |
| Remote simulator run | **Not run:** account entitlement is unavailable; no paid plan started |

## Android regression protection

Android package identifiers, Android build profiles, signing credentials, the published `v1.2.0-beta.1` APK/release tag, EAS project identity, SQLite schema, and user records were not modified. The Android JS export passed. No Android APK was generated, and nothing was pushed or merged.

## Remaining testing and release blockers

Remaining testing includes remote simulator startup/UI flows (requires an Expo Simulators-enabled account), or local iOS Simulator installation from a Mac. Required runtime cases remain startup, Signature Flow, PIN setup/authentication/recovery, synthetic account/transaction operations, backup restore, CSV export, light/dark mode, and simulator lifecycle/privacy behavior. Physical iPhone tests remain required for Keychain persistence/hardware backing, file protection and OS backups, screenshot/recording limits, and physical lifecycle transitions. Compilation alone does not establish runtime or release readiness.

The app-level export-compliance key remains unset; account-holder classification is required before TestFlight/App Store submission. No simulator runtime test or physical-device test is claimed. Stop here and wait for approval before further implementation/testing.

## Warning review and checkpoint metadata

The 884 distinct warning texts were reviewed by category and representative native target. They are warnings from upstream React Native/Expo/dependency headers, source, linker, or build scripts; the successful build has no compiler errors or fatal warning. The conditional empty-object notices are emitted by `libtool` for objects that contain no symbols in the selected build configuration. No warning identified an application-owned security defect or a runtime blocker in this compile. Keep the upstream deprecation and linker warnings on the SDK/dependency upgrade watch list, and investigate any warning that becomes an error or changes after an SDK upgrade.

The archive's SHA-256 and EAS expiration were checked for the local download. The archive and Xcode log remain in the operating-system temporary directory and are not repository files. The archive is an iOS Simulator artifact, not an installable iPhone distribution package.
## Official references

- [Expo SDK 58 app configuration](https://docs.expo.dev/versions/v58.0.0/config/app/)
- [Expo EAS iOS Simulator builds](https://docs.expo.dev/build-reference/simulators/)
- [Build and test from Windows with Expo Simulators](https://docs.expo.dev/eas/simulators/how-to/work-without-a-mac/)
- [Install an app on a remote simulator](https://docs.expo.dev/eas/simulators/how-to/install-your-app/)
- [Expo Simulators access, limits, and billing](https://docs.expo.dev/eas/simulators/reference/usage-and-billing/)
- [Expo Simulators troubleshooting](https://docs.expo.dev/eas/simulators/troubleshooting/)
- [EAS CLI config resolution](https://docs.expo.dev/eas/cli/)
- [Expo Services pricing](https://expo.dev/pricing)
- [EAS Build plan usage and billing](https://docs.expo.dev/billing/usage-based-pricing/)
- [Completed iOS Simulator artifact](https://expo.dev/artifacts/eas/mhJBJ1-P1jshyBgWTtIu6AxGXaJpSA2UTR6vo6C5OQk.tar.gz)
