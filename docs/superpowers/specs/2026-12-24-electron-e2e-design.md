# Electron E2E 测试 + 移除 Storybook 设计

日期：2026-12-24

## 背景与目的

不想继续维护 Storybook：每个组件都要写 story，53 张 baseline 要靠 Docker 生成，还要走 label 审批。同时，真正容易出数据问题的 Electron 层（IPC、SQLite、录音文件）没有任何测试。

本设计用一套启动真实 Electron app 的 Playwright E2E 取代 Storybook。

## 目标

- 覆盖 UI → preload → IPC → SQLite / 录音文件的完整链路，包括重启后的持久化。
- 保留 5 张整页截图，发现明显的布局、颜色和字体问题。
- 完全移除 Storybook、组件级截图和相关的审批流程。

## 非目标

- 云同步和登录的 E2E（需要 Firebase emulator）。现有 mock 单元测试保留。
- mobile E2E。
- 测试打包后的 DMG。
- loading、报错等少见状态的截图。

## 不能发生的事

- 测试读写用户真实的词库。
- 为了测试给 app 加后门：不加测试专用 IPC，不放宽 renderer 权限。

## 考虑过的方案

| 方案                    | 取舍                                                  | 结论     |
| ----------------------- | ----------------------------------------------------- | -------- |
| 浏览器 + `vite preview` | 最简单，但走 `previewApi` 假数据，测不到 IPC 和持久化 | 不选     |
| **build 后的 Electron** | 链路真实、速度可接受，需要小改 `main.ts` 的加载逻辑   | **采用** |
| 打包后的 DMG            | 最接近用户环境，但每次都要打包，太慢                  | 不选     |

截图方面比较过“完全不截图”和“约 5 张整页截图”，已确认采用后者。

## 设计

### App 改动

只改 `electron/main.ts` 的 `createWindow()`：

- 未打包，且设置了 `VITE_DEV_SERVER_URL`：加载 dev server 并打开 DevTools，与现在的 `npm run dev` 一致。
- 其他情况：加载 `dist/index.html`。打包版始终忽略 `VITE_DEV_SERVER_URL`。

### 测试隔离

- 每个测试用一个新的临时 `userData` 目录，通过 Chromium 的 `--user-data-dir` 传入，结束后删除。
- 启动真实 app 之前，先用独立探针确认当前 Electron 版本支持该参数。不支持时，改为由 `main.ts` 读取环境变量并调用 `app.setPath`，且仅在未打包时生效。
- 单 worker 运行，因为 app 启动时会抢占焦点。

### 覆盖场景

| 文件                 | 场景                                                                   |
| -------------------- | ---------------------------------------------------------------------- |
| `app.e2e.ts`         | 空词库启动；语言切换重启后保留；renderer 没有 Node 权限                |
| `words.e2e.ts`       | 新建、编辑、删除（取消和确认）、重复提示、空白词不能保存、重启后保留   |
| `tags-search.e2e.ts` | 新建标签、侧边栏筛选、按文本/备注/`#tag` 搜索、清除筛选                |
| `recording.e2e.ts`   | 录音、保存、重启后播放；重录替换旧文件；丢弃新录音；删词时删除录音文件 |
| `screenshots.e2e.ts` | 5 张整页截图                                                           |

录音使用 Chromium 的假麦克风，不需要真实设备或系统授权。

### 截图

- 5 张：`empty-library`、`word-list`、`edit-word`、`account-menu`、`chinese-locale`。
- 内容区固定为 1280×800，缩放为 1，版本号遮住。
- 容差为 `maxDiffPixels: 100`、`threshold: 0.1`。
- baseline 只在 CI 的 Linux 容器（Playwright 镜像，`ubuntu-24.04-arm`）里生成和对比，本地默认跳过。
- 更新方式：手动触发 `Update E2E screenshots` workflow，由它提交新图并重跑 CI。
- 直接在 PR 的 Files changed 里看图，不再需要 label 审批。

### CI

`ci.yml` 新增名为 `E2E` 的 job，跑在 `ubuntu-24.04-arm` 的 Playwright 容器里，用 `xvfb-run` 提供虚拟显示器。原本选 `macos-15`，因为 runner 排队过久改为 Linux；代价是 CI 不再覆盖 macOS 特有行为，本地运行仍在 macOS 上。容器以 root 运行，因此仅在这种情况下传 `--no-sandbox`。失败时上传 Playwright report 和 trace。

### 分两个 PR 交付

1. **PR 1：加 E2E。** Storybook 暂时保留，期间一直有测试保护。合并后把 `E2E` 加入 `main` 的必需检查。
2. **PR 2：删 Storybook。** 合并前从必需检查里移除 `Visual regression` 和 `Visual diff review`。

改分支保护之前都要先征得仓库所有者确认。

## 已知风险

| 风险                               | 处理                                                      |
| ---------------------------------- | --------------------------------------------------------- |
| `--user-data-dir` 不生效           | 先用探针验证，备选方案见“测试隔离”                        |
| Playwright 接不到 `window.confirm` | 在测试里替换 `window.confirm`                             |
| 假麦克风在 macOS 上不可用          | 在测试里让 `getUserMedia` 返回由 oscillator 生成的音频流  |
| CI 屏幕太小，窗口被压缩            | 截图前断言内容区尺寸，不符时直接失败，不生成错误 baseline |

## 留给实现者决定

测试内部的 helper 拆分，以及 README 的具体措辞。
