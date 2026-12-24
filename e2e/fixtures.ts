import { existsSync, mkdtempSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  _electron,
  test as base,
  type ElectronApplication,
  type Page,
  type TestInfo,
} from "@playwright/test";

export { expect } from "@playwright/test";

export type Vault = {
  readonly app: ElectronApplication;
  readonly page: Page;
  restart(): Promise<void>;
  recordingFiles(): string[];
};

const repoRoot = join(__dirname, "..");
const STARTUP_TIMEOUT_MS = 10_000;
const isContainerRoot = process.platform === "linux" && process.getuid?.() === 0;

function launchEnvironment(): Record<string, string> {
  const inherited = Object.entries(process.env).filter(
    (entry): entry is [string, string] =>
      entry[1] !== undefined && entry[0] !== "VITE_DEV_SERVER_URL",
  );
  return Object.fromEntries(inherited);
}

async function assertIsolated(app: ElectronApplication, userDataDir: string) {
  const actual = await app.evaluate(({ app: electronApp }) => electronApp.getPath("userData"));
  if (actual !== userDataDir) {
    throw new Error(`Expected isolated userData at ${userDataDir}, but the app uses ${actual}`);
  }
}

class VaultSession implements Vault {
  private running: { app: ElectronApplication; page: Page } | null = null;
  private readonly tracePaths: string[] = [];

  constructor(
    private readonly userDataDir: string,
    private readonly testInfo: TestInfo,
  ) {}

  get app() {
    return this.requireRunning().app;
  }

  get page() {
    return this.requireRunning().page;
  }

  async start() {
    const app = await _electron.launch({
      args: [
        `--user-data-dir=${this.userDataDir}`,
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
        "--force-device-scale-factor=1",
        ...(isContainerRoot ? ["--no-sandbox"] : []),
        repoRoot,
      ],
      env: launchEnvironment(),
    });
    try {
      await assertIsolated(app, this.userDataDir);
      await app.context().tracing.start({ screenshots: true, snapshots: true });
      const page = await app.firstWindow({ timeout: STARTUP_TIMEOUT_MS });
      this.running = { app, page };
      await page.locator(".app-shell").waitFor({ timeout: STARTUP_TIMEOUT_MS });
    } catch (error) {
      if (!this.running) await app.close();
      throw error;
    }
  }

  async stop() {
    if (!this.running) return;
    const { app } = this.running;
    this.running = null;
    const tracePath = this.testInfo.outputPath(`trace-${this.tracePaths.length + 1}.zip`);
    this.tracePaths.push(tracePath);
    try {
      await app.context().tracing.stop({ path: tracePath });
    } finally {
      await app.close();
    }
  }

  async restart() {
    await this.stop();
    await this.start();
  }

  recordingFiles() {
    const recordingsDir = join(this.userDataDir, "data", "recordings");
    return existsSync(recordingsDir) ? readdirSync(recordingsDir) : [];
  }

  discardTraces() {
    for (const tracePath of this.tracePaths) rmSync(tracePath, { force: true });
  }

  private requireRunning() {
    if (!this.running) throw new Error("The app is not running");
    return this.running;
  }
}

export const test = base.extend<{ vault: Vault }>({
  vault: async ({ browserName: _browserName }, provide, testInfo) => {
    const userDataDir = realpathSync(mkdtempSync(join(tmpdir(), "vault-e2e-")));
    const session = new VaultSession(userDataDir, testInfo);
    try {
      await session.start();
      await provide(session);
    } finally {
      try {
        await session.stop();
      } finally {
        rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5 });
      }
    }
    if (testInfo.status === testInfo.expectedStatus) session.discardTraces();
  },
});
