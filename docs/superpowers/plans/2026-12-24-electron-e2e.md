# Electron E2E + 移除 Storybook Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用启动真实 Electron app 的 Playwright E2E（含 5 张整页截图）取代 Storybook。

**Architecture:** Playwright 的 `_electron` 启动 build 后的 app，每个测试使用独立的临时 `userData`。所有测试通过一个 `vault` fixture 启动、重启 app 并检查录音文件。Task 1–6 是 PR 1，Task 7–8 是 PR 2。

**Tech Stack:** Electron 45、`@playwright/test` 1.66.0（已安装）、TypeScript、GitHub Actions `ubuntu-24.04-arm` + Playwright 镜像

**Spec:** `docs/superpowers/specs/2026-12-24-electron-e2e-design.md`

## Global Constraints

- 测试绝不能读写用户真实的 `userData`。
- 不加测试专用 IPC，不放宽 renderer 权限。
- JS/TS 不写注释，不用 lint disable 指令（`npm run lint` 会检查）。
- E2E 文件用 `.e2e.ts` 后缀，否则 Vitest 会误收 `.spec.ts` / `.test.ts`。
- 不包括云同步、登录和 mobile。
- 截图：1280×800，缩放为 1，`maxDiffPixels: 100`，`threshold: 0.1`，只在 CI 的 Linux 容器（`mcr.microsoft.com/playwright:v1.66.0-noble`，`ubuntu-24.04-arm`）里生成和对比。
- 不在本地生成或提交 baseline。
- 修改分支保护、删除 GitHub label 之前，必须先征得用户确认。

## Review Focus

1. 用户的真实 app 正开着，或已有词库：测试不能碰它（Task 1 探针 + Task 2 fixture 断言）。
2. shell 里残留 `VITE_DEV_SERVER_URL`：测试仍要加载 build 产物（Task 2）。
3. 词条只输入空格：不能保存（Task 3）。
4. 在删除确认框里点取消：词条保留（Task 3）。
5. 重录后点丢弃：原录音保留（Task 5）。

## File Structure

| 文件                                           | 职责                             |
| ---------------------------------------------- | -------------------------------- |
| `e2e/playwright.config.ts`                     | Playwright 配置                  |
| `e2e/fixtures.ts`                              | `vault` fixture：启动/重启/清理  |
| `e2e/actions.ts`                               | 多个测试共用的 UI 操作和数据准备 |
| `e2e/*.e2e.ts`                                 | 按场景拆分的测试                 |
| `e2e/__screenshots__/*.png`                    | CI 生成的 5 张 baseline          |
| `.github/workflows/e2e-screenshots-update.yml` | 手动更新 baseline                |

---

## PR 1：加 E2E（分支 `danlyh5288/e2e-test`）

### Task 1: 验证隔离，并让未打包的 app 能加载 build 产物

**Files:**

- Modify: `electron/main.ts`（`createWindow()` 的加载部分）

**Interfaces:**

- Produces: `npm run build` 后，`electron <repo>` 在没有 `VITE_DEV_SERVER_URL` 时加载 `dist/index.html`。

- [ ] **Step 1: 安装依赖并确认 Electron 可执行**

Run: `npm ci && npx electron --version`
Expected: 输出 `v45.7.0`

- [ ] **Step 2: 用探针验证 `--user-data-dir`**

在仓库外的临时目录创建 `probe/package.json`（`{"name":"probe","main":"main.js"}`）和 `probe/main.js`：

```js
const { app } = require("electron");
console.log(app.getPath("userData"));
app.exit(0);
```

Run: `npx electron --user-data-dir=<临时目录>/data <临时目录>/probe`
Expected: 输出 `<临时目录>/data`

如果输出的是别的路径：**先不要启动真实 app**。在 `electron/main.ts` 顶层、`app.whenReady()` 之前加入：未打包且设置了 `PRONUNCIATION_VAULT_USER_DATA` 时，调用 `app.setPath("userData", 该值)`。Task 2 改为传这个环境变量。

- [ ] **Step 3: 修改 `createWindow()` 的加载逻辑**

```ts
const devServerUrl = app.isPackaged ? undefined : process.env.VITE_DEV_SERVER_URL;
if (devServerUrl) {
  await mainWindow.loadURL(devServerUrl);
  mainWindow.webContents.openDevTools({ mode: "detach" });
} else {
  await mainWindow.loadFile(path.join(__dirname, "..", "..", "dist", "index.html"));
}
```

- [ ] **Step 4: 确认类型检查通过**

Run: `npm run typecheck`
Expected: 退出码 0。`scripts/dev.mjs` 始终会设置 `VITE_DEV_SERVER_URL`，所以 `npm run dev` 走原来的分支。

- [ ] **Step 5: Commit**

```bash
git add electron/main.ts
git commit -m "feat(electron): load the built renderer when no dev server is configured"
```

### Task 2: E2E 骨架和 app 启动测试

**Files:**

- Create: `e2e/playwright.config.ts`, `e2e/fixtures.ts`, `e2e/actions.ts`, `e2e/app.e2e.ts`
- Modify: `package.json`（scripts）, `tsconfig.json`（`include` 加 `"e2e"`）

**Interfaces:**

- Consumes: Task 1 的加载逻辑。
- Produces:
  - `e2e/fixtures.ts` 导出 `test`、`expect` 和：

    ```ts
    export type Vault = {
      readonly app: ElectronApplication;
      readonly page: Page;
      restart(): Promise<void>;
      recordingFiles(): string[];
    };
    ```

    `test` 提供 `vault: Vault` fixture。`restart()` 后，`vault.app` 和 `vault.page` 指向新实例，因此测试里不要缓存旧的 `page`。`recordingFiles()` 返回 `<userData>/data/recordings` 下的文件名，目录不存在时返回 `[]`。

  - `e2e/actions.ts` 导出 `switchLocale(page: Page, label: "EN" | "中文"): Promise<void>`

- [ ] **Step 1: 写测试 `e2e/app.e2e.ts`**

```ts
import { switchLocale } from "./actions";
import { expect, test } from "./fixtures";

test("starts with an empty local library from the built renderer", async ({ vault }) => {
  const { page } = vault;
  expect(page.url()).toMatch(/^file:\/\/.*\/dist\/index\.html$/);
  await expect(page.getByRole("heading", { name: "Pronunciation Vault" })).toBeVisible();
  await expect(page.locator(".brand p")).toHaveText("Local mode");
  await expect(page.getByText("0 words", { exact: true })).toBeVisible();
  await expect(page.getByText("No tags yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add the first word" })).toBeVisible();
});

test("keeps the selected language after a restart", async ({ vault }) => {
  await switchLocale(vault.page, "中文");
  await expect(vault.page.getByRole("heading", { name: "发音词库" })).toBeVisible();
  await vault.restart();
  await expect(vault.page.getByRole("heading", { name: "发音词库" })).toBeVisible();
});

test("exposes only the typed vocabulary API to the renderer", async ({ vault }) => {
  const exposed = await vault.page.evaluate(() => ({
    require: typeof Reflect.get(globalThis, "require"),
    process: typeof Reflect.get(globalThis, "process"),
    api: Object.keys(window.vocabApi ?? {}).sort(),
  }));
  expect(exposed).toEqual({
    require: "undefined",
    process: "undefined",
    api: ["recordings", "tags", "vocabulary", "words"],
  });
});
```

- [ ] **Step 2: 加配置和 script**

`e2e/playwright.config.ts`：

- `testDir: "."`，`testMatch: "*.e2e.ts"`，`outputDir: "../test-results/e2e"`
- `snapshotPathTemplate: "{testDir}/__screenshots__/{arg}{ext}"`
- `workers: 1`，`retries: 0`，`forbidOnly: Boolean(process.env.CI)`
- reporter：`list` + `html`（输出到 `../playwright-report`，`open: "never"`）
- `expect.toHaveScreenshot: { maxDiffPixels: 100, threshold: 0.1 }`

`package.json`：

```json
"test:e2e": "npm run build && playwright test --config=e2e/playwright.config.ts"
```

- [ ] **Step 3: 运行，确认失败**

Run: `npm run test:e2e`
Expected: FAIL，找不到 `./fixtures` 和 `./actions`

- [ ] **Step 4: 实现 `e2e/fixtures.ts` 和 `switchLocale`**

`vault` fixture 的要求：

- 目录用 `realpathSync(mkdtempSync(join(tmpdir(), "vault-e2e-")))` 创建。macOS 的 tmp 是 symlink，不取真实路径会导致下面的断言误报。
- 用 `_electron.launch` 启动，参数依次为 `--user-data-dir=<目录>`、`--use-fake-device-for-media-stream`、`--use-fake-ui-for-media-stream`、`--force-device-scale-factor=1`、仓库根目录。
- 传入的 `env` 复制 `process.env`，但去掉 `VITE_DEV_SERVER_URL`。
- 每次启动后，断言主进程的 `app.getPath("userData")` 等于临时目录，不符则抛错。
- 每次启动后调用 `app.context().tracing.start({ screenshots: true, snapshots: true })`。`_electron` 启动的 app 不依赖配置里的 `use.trace`。
- 每次关闭前停止 tracing。测试失败时保存为 `testInfo.outputPath("trace-<n>.zip")`；`restart()` 时结果未知，所以先保存，测试通过后再删掉。
- 结束时关闭 app 并删除临时目录，测试失败时也要执行。

`switchLocale`：点击 `Account` / `账户` region 里的按钮，再点击名称为 `label` 的 `menuitemradio`。

- [ ] **Step 5: 运行，确认通过**

Run: `npm run test:e2e && npm run typecheck && npm run lint && npm test -- --run`
Expected: 3 个 E2E 通过，其余命令退出码为 0，且 Vitest 没有收集 `e2e/` 下的文件

- [ ] **Step 6: 确认残留的 dev server 变量不影响测试**

Run: `VITE_DEV_SERVER_URL=http://127.0.0.1:1 npm run test:e2e -- app.e2e.ts`
Expected: 3 个通过

- [ ] **Step 7: Commit**

```bash
git add e2e package.json tsconfig.json
git commit -m "test(e2e): launch the real Electron app with isolated user data"
```

### Task 3: 词条增删改和持久化

**Files:**

- Create: `e2e/words.e2e.ts`
- Modify: `e2e/actions.ts`

**Interfaces:**

- Consumes: Task 2 的 `vault`。
- Produces（`e2e/actions.ts`）：
  - `wordRow(page: Page, text: string): Locator`：`.word-row` 中 `<strong>` 文本完全等于 `text` 的那一行
  - `addWord(page: Page, input: { text: string; toneNote?: string }): Promise<void>`：点 `Add word`，填写，点 `Save`，等到出现 `Saved`

- [ ] **Step 1: 写测试 `e2e/words.e2e.ts`**

```ts
import { addWord, wordRow } from "./actions";
import { expect, test } from "./fixtures";

test("keeps created and edited words after a restart", async ({ vault }) => {
  await addWord(vault.page, { text: "侬好", toneNote: "second syllable short" });
  await wordRow(vault.page, "侬好").click();
  await vault.page.getByPlaceholder("e.g. hello").fill("侬好呀");
  await vault.page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(vault.page.getByText("Saved", { exact: true })).toBeVisible();

  await vault.restart();

  await expect(vault.page.getByText("1 word", { exact: true })).toBeVisible();
  await expect(wordRow(vault.page, "侬好呀")).toContainText("second syllable short");
  await expect(wordRow(vault.page, "侬好")).toHaveCount(0);
});

test("deletes a word only after confirmation", async ({ vault }) => {
  const { page } = vault;
  await addWord(page, { text: "辰光" });

  page.once("dialog", (dialog) => void dialog.dismiss());
  await page.getByRole("button", { name: "Delete word" }).click();
  await expect(wordRow(page, "辰光")).toBeVisible();

  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Delete word" }).click();
  await expect(wordRow(page, "辰光")).toHaveCount(0);

  await vault.restart();
  await expect(vault.page.getByText("0 words", { exact: true })).toBeVisible();
});

test("warns about duplicates and rejects blank words", async ({ vault }) => {
  const { page } = vault;
  await addWord(page, { text: "侬好" });
  await page.getByRole("button", { name: "Add word" }).click();
  const word = page.getByPlaceholder("e.g. hello");
  await word.fill("侬好");
  await expect(page.getByText("Duplicate word: 侬好")).toBeVisible();
  await word.fill("   ");
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `npm run test:e2e -- words.e2e.ts`
Expected: FAIL，`addWord` / `wordRow` 未导出

- [ ] **Step 3: 在 `e2e/actions.ts` 实现 `wordRow` 和 `addWord`**

- [ ] **Step 4: 运行，确认通过**

Run: `npm run test:e2e -- words.e2e.ts`
Expected: 3 个通过

如果 `dialog` 事件不触发，弹出了原生对话框：把两处 `page.once("dialog", …)` 换成 `page.evaluate`，让 `window.confirm` 分别返回 `false` 和 `true`。

- [ ] **Step 5: Commit**

```bash
git add e2e
git commit -m "test(e2e): cover word editing, deletion and persistence"
```

### Task 4: 标签和搜索

**Files:**

- Create: `e2e/tags-search.e2e.ts`
- Modify: `e2e/actions.ts`

**Interfaces:**

- Consumes: `vault`、`wordRow`。
- Produces（`e2e/actions.ts`）：
  - `type SeedWord = { text: string; toneNote?: string; tag?: string }`
  - `seedLibrary(page: Page, words: SeedWord[]): Promise<void>`：通过 `window.vocabApi` 按顺序创建标签和词条，然后 `page.reload()`，等到显示正确的词条数。列表按 `updatedAt` 倒序，因此每次创建之间至少间隔 5ms，保证顺序稳定。

- [ ] **Step 1: 写测试 `e2e/tags-search.e2e.ts`**

```ts
import { seedLibrary, wordRow } from "./actions";
import { expect, test } from "./fixtures";

test("creates a tag while adding a word and keeps it after a restart", async ({ vault }) => {
  const { page } = vault;
  await page.getByRole("button", { name: "Add word" }).click();
  await page.getByPlaceholder("e.g. hello").fill("谢谢");
  await page.getByPlaceholder("e.g. Lesson 1").fill("问候");
  await page.getByRole("button", { name: "Create tag" }).click();
  await expect(page.getByRole("combobox", { name: "Tag" })).toHaveText("问候");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  await vault.restart();
  await expect(vault.page.locator(".tag-filter", { hasText: "问候" })).toContainText("1");
  await expect(wordRow(vault.page, "谢谢")).toContainText("问候");
});

test("filters by sidebar tag, text, note and #tag", async ({ vault }) => {
  const { page } = vault;
  await seedLibrary(page, [
    { text: "谢谢", tag: "问候" },
    { text: "弄堂", tag: "地点", toneNote: "falls at the end" },
    { text: "落雨" },
  ]);
  const search = page.getByLabel("Search words");
  const expectOnly = async (text: string) => {
    await expect(page.locator(".word-row")).toHaveCount(1);
    await expect(wordRow(page, text)).toBeVisible();
  };

  await page.locator(".tag-filter", { hasText: "问候" }).click();
  await expectOnly("谢谢");
  await page.locator(".filter-button", { hasText: "Untagged" }).click();
  await expectOnly("落雨");
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.locator(".word-row")).toHaveCount(3);

  await search.fill("弄");
  await expectOnly("弄堂");
  await search.fill("FALLS");
  await expectOnly("弄堂");
  await search.fill("#问候");
  await expectOnly("谢谢");
  await search.fill("missing");
  await expect(page.getByText("No matching words")).toBeVisible();
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `npm run test:e2e -- tags-search.e2e.ts`
Expected: FAIL，`seedLibrary` 未导出

- [ ] **Step 3: 在 `e2e/actions.ts` 实现 `SeedWord` 和 `seedLibrary`**

- [ ] **Step 4: 运行，确认通过**

Run: `npm run test:e2e -- tags-search.e2e.ts`
Expected: 2 个通过

- [ ] **Step 5: Commit**

```bash
git add e2e
git commit -m "test(e2e): cover tags and search"
```

### Task 5: 录音

**Files:**

- Create: `e2e/recording.e2e.ts`
- Modify: `e2e/actions.ts`

**Interfaces:**

- Consumes: `vault.recordingFiles()`、`addWord`、`wordRow`。
- Produces（`e2e/actions.ts`）：
  - `recordClip(page: Page, buttonName: "Record" | "Record again"): Promise<void>`：点录音按钮，等 `.recorder .timer` 显示至少 `0:01`，点 `Stop`，等到出现 `Pending save`
  - `saveWord(page: Page): Promise<void>`：点 `Save`，等到出现 `Saved`。`addWord` 也改用它。

- [ ] **Step 1: 写测试 `e2e/recording.e2e.ts`**

```ts
import { addWord, recordClip, saveWord, wordRow } from "./actions";
import { expect, test } from "./fixtures";

test("saves a recording that still plays after a restart", async ({ vault }) => {
  await addWord(vault.page, { text: "侬好" });
  await recordClip(vault.page, "Record");
  expect(vault.recordingFiles()).toEqual([]);
  await saveWord(vault.page);
  expect(vault.recordingFiles()).toHaveLength(1);

  await vault.restart();
  await wordRow(vault.page, "侬好").click();
  const audio = vault.page.locator("audio.audio-player");
  await expect(audio).toHaveAttribute("src", /^recording:\/\/local\//);
  await audio.evaluate((element: HTMLAudioElement) => element.play());
  await expect
    .poll(() => audio.evaluate((element: HTMLAudioElement) => element.currentTime))
    .toBeGreaterThan(0);
});

test("replaces the old recording file and removes it with the word", async ({ vault }) => {
  const { page } = vault;
  await addWord(page, { text: "辰光" });
  await recordClip(page, "Record");
  await saveWord(page);
  const [original] = vault.recordingFiles();

  await recordClip(page, "Record again");
  await saveWord(page);
  expect(vault.recordingFiles()).toHaveLength(1);
  expect(vault.recordingFiles()).not.toContain(original);

  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Delete word" }).click();
  await expect(wordRow(page, "辰光")).toHaveCount(0);
  expect(vault.recordingFiles()).toEqual([]);
});

test("keeps the saved recording when a new take is discarded", async ({ vault }) => {
  const { page } = vault;
  await addWord(page, { text: "弄堂" });
  await recordClip(page, "Record");
  await saveWord(page);
  const saved = vault.recordingFiles();

  await recordClip(page, "Record again");
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(page.getByText("Pending save", { exact: true })).toHaveCount(0);
  await expect(page.locator("audio.audio-player")).toHaveAttribute("src", /^recording:/);
  expect(vault.recordingFiles()).toEqual(saved);
});
```

如果 Task 3 改用了 `window.confirm` 替换方案，这里的 `dialog` 也用同样的写法。

- [ ] **Step 2: 运行，确认失败**

Run: `npm run test:e2e -- recording.e2e.ts`
Expected: FAIL，`recordClip` / `saveWord` 未导出

- [ ] **Step 3: 在 `e2e/actions.ts` 实现 `recordClip` 和 `saveWord`**

- [ ] **Step 4: 运行，确认通过**

Run: `npm run test:e2e`
Expected: 11 个通过

如果 `getUserMedia` 报错或请求系统授权：在 `recordClip` 点击之前用 `page.evaluate` 替换 `navigator.mediaDevices.getUserMedia`，返回由 `OscillatorNode` 接到 `MediaStreamAudioDestinationNode` 得到的 `stream`。

- [ ] **Step 5: Commit**

```bash
git add e2e
git commit -m "test(e2e): cover recording, replacement and cleanup"
```

### Task 6: 截图、CI 和文档，提交 PR 1

**Files:**

- Create: `e2e/screenshots.e2e.ts`, `.github/workflows/e2e-screenshots-update.yml`, `e2e/__screenshots__/*.png`（来自 CI）
- Modify: `.github/workflows/ci.yml`, `README.md`, `AGENTS.md`

**Interfaces:**

- Consumes: `vault`、`seedLibrary`、`wordRow`、`switchLocale`。
- Produces: 名为 `E2E` 的 CI 检查；环境变量 `E2E_SCREENSHOTS=1` 开启截图对比。

- [ ] **Step 1: 写 `e2e/screenshots.e2e.ts`**

```ts
import { seedLibrary, switchLocale, wordRow } from "./actions";
import { expect, test } from "./fixtures";

const library = [
  { text: "落雨" },
  { text: "弄堂", tag: "Places", toneNote: "The second syllable is lighter and falls." },
  { text: "侬好", tag: "Daily phrases", toneNote: "Keep the second syllable short." },
];

test.skip(!process.env.E2E_SCREENSHOTS, "Screenshots are compared in the CI Linux container only");

test.beforeEach(async ({ vault }) => {
  await vault.app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setContentSize(1280, 800),
  );
  await expect
    .poll(() => vault.page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]))
    .toEqual([1280, 800, 1]);
});

test("empty library", async ({ vault }) => {
  await expect(vault.page.getByText("0 words", { exact: true })).toBeVisible();
  await expect(vault.page).toHaveScreenshot("empty-library.png");
});

test("word list", async ({ vault }) => {
  await seedLibrary(vault.page, library);
  await expect(vault.page).toHaveScreenshot("word-list.png");
});

test("edit word", async ({ vault }) => {
  await seedLibrary(vault.page, library);
  await wordRow(vault.page, "弄堂").click();
  await expect(vault.page.getByRole("heading", { name: "弄堂" })).toBeVisible();
  await expect(vault.page).toHaveScreenshot("edit-word.png");
});

test("account menu", async ({ vault }) => {
  const { page } = vault;
  await page.getByRole("region", { name: "Account" }).getByRole("button").click();
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(page).toHaveScreenshot("account-menu.png", {
    mask: [page.locator(".account-menu-version")],
  });
});

test("chinese locale", async ({ vault }) => {
  await seedLibrary(vault.page, library);
  await switchLocale(vault.page, "中文");
  await expect(vault.page.getByRole("menu")).toHaveCount(0);
  await wordRow(vault.page, "弄堂").click();
  await expect(vault.page).toHaveScreenshot("chinese-locale.png");
});
```

- [ ] **Step 2: 确认本地会跳过**

Run: `npm run test:e2e`
Expected: 11 个通过，5 个跳过，没有生成 `e2e/__screenshots__`

- [ ] **Step 3: 在 `ci.yml` 加 `e2e` job**

- `name: E2E`，在 `ubuntu-24.04-arm` 的 Playwright 容器里用 `xvfb-run -a` 运行，`env: E2E_SCREENSHOTS: "1"`
- 步骤：checkout、Node 22（npm cache）、`npm ci`、`npx electron --version`（确保 Electron 已下载）、`npm run test:e2e`
- 失败时上传名为 `e2e-report` 的 artifact，包含 `playwright-report/`、`test-results/e2e/`、`e2e/__screenshots__/`，保留 14 天

- [ ] **Step 4: 创建 `.github/workflows/e2e-screenshots-update.yml`**

- `name: Update E2E screenshots`，只支持 `workflow_dispatch`，且 `github.ref != 'refs/heads/main'` 才运行
- 运行环境同 Step 3，权限为 `contents: write`；镜像里没有 `gh`，所以由另一个有 `actions: write` 权限的 job 触发 CI
- 安装步骤同 Step 3，然后运行 `npm run test:e2e -- screenshots.e2e.ts --update-snapshots=all`
- `e2e/__screenshots__` 有变化时，以 `github-actions[bot]` 提交 `test(e2e): update screenshots` 并 push，再执行 `gh workflow run ci.yml --ref "$GITHUB_REF_NAME"`。用 `GITHUB_TOKEN` push 不会自动触发 CI。

- [ ] **Step 5: 更新文档**

- `README.md`：在 checks 之后加 E2E 小节，说明 `npm run test:e2e`、隔离的临时 `userData`、本地跳过截图，以及 `gh workflow run e2e-screenshots-update.yml --ref <branch>`。
- `AGENTS.md`：Checks 加 `npm run test:e2e`；规则加一条：改动用户流程时更新 `e2e/`，不要在本地生成截图 baseline。

- [ ] **Step 6: 跑完整检查并提交**

Run: `npm run format && npm run lint && npm run typecheck && npm test -- --run && npm run test:e2e && npm audit`
Expected: 全部退出码 0

```bash
git add e2e .github/workflows README.md AGENTS.md docs
git commit -m "test(e2e): add full-page screenshots and CI job"
```

- [ ] **Step 7: 开 PR 并生成首批 baseline**

push 并开 PR。更新 workflow 还没进 `main`，暂时无法手动触发，所以首批图从 CI 取：第一次 `E2E` 会因为缺少 baseline 失败，但会把图写入 `e2e-report` artifact。

Run: `gh run download <run-id> --name e2e-report --dir <仓库外的空目录>`

逐张看过 5 张图，确认没有缺字、裁切或 loading 状态后，复制到 `e2e/__screenshots__/`，提交并 push。

Expected: `E2E`、`test` 和现有的 visual 检查全部通过

- [ ] **Step 8: 确认截图稳定**

重跑两次 `E2E` job。
Expected: 两次都通过。如果有波动，先找出变化的区域并修正，不要直接放宽容差。

- [ ] **Step 9: 用户合并 PR 1 后，经确认把 `E2E` 加入必需检查**

```bash
gh api -X POST repos/danlyh5288/language_learning/branches/main/protection/required_status_checks/contexts -f "contexts[]=E2E"
```

---

## PR 2：移除 Storybook（PR 1 合并后，从 `main` 新建 `danlyh5288/remove-storybook`）

### Task 7: 移动 fixtures，删除 Storybook 和视觉回归

**Files:**

- Move: `src/stories/fixtures.ts` → `src/test/fixtures.ts`
- Modify: `src/components/{AccountMenu,WordDetailPanel,WordListPanel}.test.tsx`, `package.json`, `package-lock.json`, `tsconfig.json`, `.gitignore`, `.github/workflows/ci.yml`, `README.md`, `AGENTS.md`, `CHANGELOG.md`
- Delete: 见 Step 2

**Interfaces:**

- Produces: `src/test/fixtures.ts` 只导出 `fixtureTags`、`fixtureWords`、`buildLargeFixtureLibrary`、`localCloudStatus`。

- [ ] **Step 1: 移动 fixtures**

`git mv` 后，把 3 个测试的 import 改为 `../test/fixtures`，并删掉只有 story 在用的导出：`fixtureAppVersion`、`fixtureWordWithRecording`、`fixtureWordWithoutRecording`、`fixtureVerifiedUser`、`fixtureUnverifiedUser`、`syncedCloudStatus`。

Run: `npm test -- --run`
Expected: 全部通过

- [ ] **Step 2: 删除文件**

```bash
git rm -r .storybook visual-tests src/stories scripts/visual-review
git rm 'src/*.stories.tsx' scripts/visual-tests-docker.mjs scripts/visual-diff-summary.mjs .github/workflows/visual-review.yml .github/workflows/visual-baselines-update.yml
```

`WordDetailPanel` 的 `loadPlaybackUrl` 和 `AccountMenu` 的 `appVersion` prop 要保留，单元测试还在用。

- [ ] **Step 3: 清理配置**

- `npm uninstall storybook @storybook/react-vite`，保留 `@playwright/test`
- `package.json`：删除 `storybook`、`storybook:build`、`test:visual`、`test:visual:docker`、`test:visual:update`；`lint` 保留 `check-playwright-image.mjs`，E2E 仍使用该镜像
- `tsconfig.json`：`include` 改为 `["src", "shared", "e2e"]`
- `.gitignore`：删除 `storybook-static/`
- `ci.yml`：删除 `visual-regression` job

- [ ] **Step 4: 更新文档**

- `README.md`：删除 “Storybook and Visual Regression” 一节；Tech Stack 改为 Playwright E2E；必需检查改为 `test` 和 `E2E`
- `AGENTS.md`：删除 story 和 visual baseline 规则及相关命令；唯一允许提交的截图目录改为 `e2e/__screenshots__/`
- `CHANGELOG.md` 的 Unreleased → Removed：记录 Storybook 和组件截图已由 Electron E2E 取代

- [ ] **Step 5: 确认没有残留**

Run: `git grep -niE 'storybook|stories|visual-(tests|diff|review|baselines)|test:visual' -- ':!package-lock.json' ':!docs' ':!CHANGELOG.md'`
Expected: 没有输出

- [ ] **Step 6: 跑完整检查**

Run: `npm ci && npm run format:check && npm run lint && npm run typecheck && npm test -- --run && npm run test:e2e && npm audit`
Expected: 全部退出码 0。Vitest 会少 9 个测试，它们只测已删除的 `scripts/visual-review`。

- [ ] **Step 7: Commit 并开 PR**

```bash
git add -A
git commit -m "chore: remove Storybook and component visual regression"
```

### Task 8: 切换必需检查

- [ ] **Step 1: 确认 PR 2 的 `test` 和 `E2E` 都通过**

`Visual diff review` 仍会从 `main` 触发并显示失败，因为 PR 删除了 baseline，这是预期行为。不要自己加 `visual-diff-approved` label。

- [ ] **Step 2: 经用户确认后，移除两个旧的必需检查**

```bash
gh api -X DELETE repos/danlyh5288/language_learning/branches/main/protection/required_status_checks/contexts -f "contexts[]=Visual regression" -f "contexts[]=Visual diff review"
gh api repos/danlyh5288/language_learning/branches/main/protection/required_status_checks --jq .contexts
```

Expected: 输出 `["test","E2E"]`

- [ ] **Step 3: 用户合并 PR 2 后，经确认删除不再使用的 label**

`update-visual-baselines` 和 `visual-diff-approved`。

- [ ] **Step 4: 验证更新 workflow**

在一个测试分支上运行 `gh workflow run e2e-screenshots-update.yml --ref <branch>`。
Expected: 运行成功；截图没有变化时不产生 commit
