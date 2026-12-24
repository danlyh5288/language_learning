# 发音词库

本地优先的 Electron 桌面应用，用来保存语言课上的词汇、标签、音调备注和自己录制的发音。当前 MVP 面向上海话学习场景，但数据模型不绑定某一种语言。

## Features

- 添加、编辑、删除词条
- 每个词条可设置一个标签和一段音调备注
- 录制自己的发音，保存后可随时替换旧录音
- 按词、备注、标签搜索，支持 `#标签名` 快速过滤
- 所有数据保存在本机，不需要账号或云服务
- 登录后可用 Firebase 在桌面和移动端实时同步词条、标签和当前录音

## Tech Stack

- Electron for the desktop shell and local file access
- React + TypeScript + Vite for the renderer
- `sql.js` for a local SQLite database file
- `MediaRecorder` for browser-native audio capture
- Firebase Auth, Firestore, and Cloud Storage for optional cloud sync support (runs on the free Spark plan; no Cloud Functions)
- Vitest + Testing Library for UI flow tests
- Playwright for end-to-end tests against the real Electron app
- Storybook + Playwright for component stories and visual regression screenshots

## Local Development

Install dependencies:

```bash
npm install
```

Run the full Electron app:

```bash
npm run dev
```

Run only the renderer preview:

```bash
npm run dev:renderer
```

Run the mobile app from the Expo workspace:

```bash
npm run mobile:dev
npm run mobile:ios
npm run mobile:android
```

Build:

```bash
npm run build
```

Package a macOS DMG:

```bash
npm run dist:mac
```

Package a macOS DMG and bump the desktop package version first:

```bash
npm run dist:mac:bump
npm run dist:mac:bump --release=minor
npm run dist:mac:bump --release=0.2.0
```

`dist:mac:bump` updates the root `package.json` version, which controls the DMG filename. It does not change the mobile workspace version.

The DMG is written to `release/`. Local DMG artifacts are ignored by Git. The local build targets the current Mac architecture and is unsigned by default, so macOS may show the standard warning for unidentified developers.

Run checks:

```bash
npm run typecheck
npm test -- --run
npm run build
npm run test:e2e
npm run mobile:typecheck
npm run mobile:test
npm audit
```

## End-to-End Tests

```bash
npm run test:e2e
```

This builds the app and drives the real Electron window with Playwright, covering the UI, IPC, SQLite persistence, and recording files. Every test starts with its own temporary `userData` directory, so your local library is never touched. Local runs open up to four app windows that take focus. Recordings use Chromium's fake microphone.

Full-page screenshots in `e2e/__screenshots__/` are only compared in CI, inside the pinned `mcr.microsoft.com/playwright` Linux image, and are skipped locally. After an intended visual change, regenerate them on your branch and review the images in the PR:

```bash
gh workflow run e2e-screenshots-update.yml --ref <branch>
```

The workflow's own commit does not trigger the `Visual diff review` status. While that check is still required, close and reopen the PR afterwards.

When the `E2E` check fails, download the `e2e-report` artifact for the Playwright report, screenshot diffs, and traces.

## Storybook and Visual Regression

Browse the desktop renderer components in isolation:

```bash
npm run storybook
```

Stories live next to their components (`src/**/*.stories.tsx`). Store-connected components read their state from `parameters.appState`, and the toolbar switches between English and Chinese.

Every story has a committed baseline screenshot in `visual-tests/__screenshots__/`. Screenshots are always rendered inside the `mcr.microsoft.com/playwright` Docker image on `linux/arm64`, the same environment CI uses, so local runs need Docker (Docker Desktop, OrbStack, or Colima):

```bash
npm run test:visual:docker
npm run test:visual:update
```

Each screenshot is cropped to the story's rendered content (including menus and dialogs portaled to `<body>`) with a 24px margin and 64px below for shadows; full-screen stories and modals keep the whole 1280×800 viewport. `test:visual:docker` compares the current Storybook build against the baselines. `test:visual:update` rewrites the baselines and removes screenshots for deleted stories.

In CI, two checks guard the screenshots:

- **Visual regression** fails when a story no longer matches its baseline. The run uploads a `visual-diff-report` artifact; open `playwright-report/index.html` to see expected, actual, and diff images side by side.
- **Visual diff review** is a commit status set by `.github/workflows/visual-review.yml`. It fails on any PR commit that changes baseline PNGs until a reviewer has looked at the image diffs in **Files changed** and added the `visual-diff-approved` label. The label approves that exact head commit and is removed automatically. A later push keeps the approval only when the baseline directory is byte-for-byte unchanged; otherwise the label must be added again after a fresh review.

To accept an intended visual change, either commit the output of `npm run test:visual:update`, or add the `update-visual-baselines` label to the PR so CI regenerates and commits the baselines and re-runs CI on that commit. Then review the PNG diffs and add `visual-diff-approved`.

Make `test`, `E2E`, `Visual regression`, and `Visual diff review` required checks in the `main` branch protection rules.

## Data Storage

In Electron, app data is stored under Electron's `app.getPath("userData")` directory:

- `data/vocabulary.sqlite` stores words, tags, and recording metadata.
- `data/recordings/` stores local audio files.

The renderer uses a safe preload API instead of direct Node access. Audio playback uses the custom `recording://` protocol, which resolves recordings through the main process.

When running the renderer outside Electron, the app uses a browser-only preview API backed by `localStorage`. That preview mode is for UI development only.

In React Native, `mobile/` uses an independent Expo SQLite database named `vocabulary.sqlite` and stores recordings inside the app sandbox. The mobile app starts from its own empty local library and does not read or sync the Electron data directory.

## Firebase Cloud Sync

Cloud sync is optional for local-only use. After a user signs in, the app initializes the user's cloud library, imports the local library only if that cloud library has not been initialized, and switches to cloud mode automatically.

- Web/Electron uses the Firebase Web SDK with Firestore persistent local cache.
- Mobile uses React Native Firebase and requires an Expo dev client or production custom build.
- Firestore stores `users/{uid}/tags/{tagId}` and `users/{uid}/words/{wordId}` metadata.
- Cloud Storage stores recordings under `recordings/{uid}/{wordId}/{recordingId}.{ext}`.
- Firestore's offline behavior is used for text metadata; conflicts follow Firebase last-write-wins semantics.
- Recording uploads use a local queue because Cloud Storage does not provide the same offline write queue as Firestore.
- When a re-recording finishes uploading, the client points the word at the new file and then deletes the replaced Storage object.

Firebase project files:

- `firestore.rules` protects user-scoped vocabulary documents behind Auth ownership.
- `storage.rules` protects recording files behind Auth ownership.

For desktop/Web builds, copy `.env.example` to `.env.local` and fill in the Firebase Web app config from Firebase Console. `.env.local` is ignored by Git.
Enable the Email/Password sign-in provider in Firebase Auth and configure the verification email template. New email/password accounts receive a verification email after registration, but verification does not block cloud sync.

## Monitor / Service Health

The developer diagnostics panel checks the optional cloud-sync chain locally: Auth session, Firestore readability, Storage SDK state, and the recording upload queue. Snapshots stay on the device; the UID is only shown as a truncated hash.

For mobile builds, download the Firebase native app config files and place them locally:

- `mobile/GoogleService-Info.plist`
- `mobile/google-services.json`

These files are ignored by Git.

## MVP Limits

- Cloud sync starts after login; local-only use still works without accounts.
- Each word has one primary tag and one current recording.
- No automatic transcription, pronunciation scoring, or teacher reference audio.
