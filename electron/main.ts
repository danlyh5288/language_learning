import { app, BrowserWindow, ipcMain, net, protocol } from "electron";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createVocabularyStore, type VocabularyStore } from "./storage";
import type { RecordingSaveInput, WordInput, WordListFilters } from "../shared/types";

protocol.registerSchemesAsPrivileged([
  {
    scheme: "recording",
    privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true },
  },
]);

let mainWindow: BrowserWindow | null = null;

function showMainWindow(): void {
  if (!mainWindow) return;
  if (!mainWindow.isVisible()) mainWindow.show();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
  if (process.platform === "darwin") app.focus({ steal: true });
}

async function createWindow(): Promise<void> {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 1060,
    minHeight: 720,
    title: "发音词库",
    backgroundColor: "#f6f8f7",
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, "preload.js"),
    },
  });
  mainWindow.once("ready-to-show", showMainWindow);
  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  const devServerUrl = app.isPackaged ? undefined : process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    await mainWindow.loadURL(devServerUrl);
    mainWindow.webContents.openDevTools({ mode: "detach" });
  } else {
    await mainWindow.loadFile(path.join(__dirname, "..", "..", "dist", "index.html"));
  }
  setTimeout(showMainWindow, 1000);
}

function registerHandlers(store: VocabularyStore): void {
  protocol.handle("recording", async (request) => {
    const wordId = decodeURIComponent(new URL(request.url).pathname.replace(/^\//, ""));
    const recordingPath = store.getRecordingPath(wordId);
    return recordingPath
      ? net.fetch(pathToFileURL(recordingPath).toString())
      : new Response("Recording not found", { status: 404 });
  });

  const ipcRoutes: Record<string, (...args: never[]) => unknown> = {
    "vocabulary:load": () => store.loadVocabulary(),
    "words:list": (filters?: WordListFilters) => store.listWords(filters),
    "words:create": (input: WordInput) => store.createWord(input),
    "words:update": (id: string, input: WordInput) => store.updateWord(id, input),
    "words:delete": (id: string) => store.deleteWord(id),
    "tags:list": () => store.listTags(),
    "tags:create": (name: string) => store.createTag(name),
    "recordings:saveForWord": (input: RecordingSaveInput) => store.saveRecording(input),
    "recordings:getPlaybackUrl": (wordId: string) => store.getPlaybackUrl(wordId),
    "recordings:readForWord": (wordId: string) => store.readRecording(wordId),
  };
  for (const [channel, handler] of Object.entries(ipcRoutes)) {
    ipcMain.handle(channel, (_event, ...args) => handler(...(args as never[])));
  }
}

app.whenReady().then(async () => {
  registerHandlers(await createVocabularyStore(app.getPath("userData")));
  await createWindow();
  app.on("activate", () =>
    BrowserWindow.getAllWindows().length === 0 ? void createWindow() : showMainWindow(),
  );
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
