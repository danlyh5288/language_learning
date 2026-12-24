# Changelog

All notable changes to this project will be documented in this file.

## Unreleased

### Added

- Electron end-to-end tests with Playwright, covering words, tags, search, recordings, and persistence across restarts.

### Security

- Override `parse5` to `^8.1.1` to clear GHSA-wp8c-jm64-5g84 (denial of service), pulled in through `jest-expo`'s `jest-environment-jsdom`, which depends on `parse5@^7`. Test tooling only.
- Override `semver` to `^7.8.6` to clear GHSA-rfgr-cjwv-66j6 (ReDoS in range parsing) pulled in through `electron-builder`, which pins `semver@~7.7.3`.

### Changed

- Desktop/web: virtualize the word list with `@tanstack/react-virtual` so only the rows near the visible window are mounted, keeping scrolling and filtering responsive in large libraries.
- Desktop/web: jump the word list back to the first result when the search text or tag filter changes, instead of leaving it scrolled to the end of the new results.

### Removed

- Cloud Functions workspace (`monitorHealth`, `monitorIngest`, `stripeWebhook`, `cleanupReplacedRecording`); cloud sync now runs on the Firebase Spark plan without Functions.
- Diagnostics "Submit" upload to OpenObserve and the Functions health check.
- Unused Stripe entitlement schema and Firestore rule.

### Fixed

- Desktop/web and mobile: delete the replaced recording from Cloud Storage after a re-recording upload is linked to the word, instead of relying on the never-deployed cleanup function.
- Desktop/web and mobile: process the recording upload queue serially and oldest-first, and drop superseded queued uploads when a word is re-recorded, so an older recording can never overwrite or delete a newer one.

## 0.1.9 - 2026-12-11

### Security

- Upgrade all dependencies to clear every `npm audit` advisory (5 critical, 30 high, 45 moderate before; 0 after).

### Changed

- Desktop/web: Electron 45, React 19.3, Firebase JS SDK 13, lucide-react 1.x, Vitest 5, jsdom 31, TypeScript 7, and electron-builder 27 (pre-release; config migrated to the v27 schema).
- Mobile: Expo SDK 58, React Native 0.88, React Native Firebase 27, and Jest 30; move cloud sync to the React Native Firebase modular API.
- Functions: firebase-admin 14, firebase-functions 7.4, and Stripe 23; declare the Node 22 runtime.
- Rename Vite/Vitest configs to `.mts` for Vite's native config loader.
- Modularize desktop and mobile components, hooks, styles, and the cloud layer.
- Bump the macOS DMG package version to `0.1.9`.

## 0.1.8 - 2026-06-28

### Changed

- Reduce Firestore vocabulary reads by loading tags and words once per refresh, filtering locally, and ignoring initial snapshot callbacks.
- Bump the macOS DMG package version to `0.1.8`.

## 0.1.7 - 2026-06-28

### Added

- Add a Radix Dropdown Menu account entry for desktop account, language, cloud sync, and diagnostics actions.

### Changed

- Move desktop language selection and cloud sync controls into the lower-left account menu.
- Bump the macOS DMG package version to `0.1.7`.

## 0.1.6 - 2026-06-28

### Added

- Add desktop English/Chinese localization with English as the default.
- Add Radix UI Dialog and Select primitives for desktop modals and tag selection.

### Changed

- Bump the macOS DMG package version to `0.1.6`.

## 0.1.5 - 2026-06-26

### Fixed

- Suppress the duplicate-word warning while a realtime save is still pending.

### Changed

- Bump the macOS DMG package version to `0.1.5`.

## 0.1.4 - 2026-06-24

### Fixed

- Import local recordings through desktop IPC during first cloud sync instead of fetching the local playback URL.
- Keep cloud activation moving when one local recording cannot be read.

### Changed

- Bump the macOS DMG package version to `0.1.4`.

## 0.1.3 - 2026-06-24

### Fixed

- Let Firebase login and registration complete even when cloud activation fails.
- Show clearer setup guidance when Firestore or cloud rules are not ready.

### Changed

- Bump the macOS DMG package version to `0.1.3`.

## 0.1.2 - 2026-06-24

### Added

- Add login-triggered realtime cloud sync for desktop and mobile.
- Add cloud change subscriptions for desktop Firestore snapshots and mobile repositories.

### Changed

- Enable cloud sync after login without requiring a subscription or verified email.
- Bump the macOS DMG package version to `0.1.2`.

### Security

- Protect cloud vocabulary documents and recording storage by authenticated owner instead of paid entitlement.

## 0.1.1 - 2026-06-20

### Added

- Add Firebase email/password registration with verification email and resend support.
- Add `version:bump` and `dist:mac:bump` scripts for versioned DMG packaging.

### Changed

- Show cloud auth validation, registration errors, and verification status in the cloud sync panel.
- Require verified Firebase email plus active entitlement before enabling cloud sync.
- Load desktop Firebase Web config from local Vite env instead of committed source.
- Bump the macOS DMG package version to `0.1.1`.

### Security

- Enforce verified Firebase email for cloud vocabulary documents and recording storage.

## 0.1.0 - 2026-06-18

### Added

- Add the local-first Electron vocabulary study app with local SQLite persistence and recording storage.
- Add the Expo React Native mobile vocabulary MVP.
- Add optional Firebase cloud sync for authenticated, entitled users across desktop and mobile.
- Add Firebase Firestore and Storage security rules, rules emulator coverage, and Cloud Functions for sync entitlement and recording cleanup.
