import { contextBridge, ipcRenderer } from "electron";
import type { VocabApi } from "../shared/types";

const invoke =
  <T>(channel: string) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(channel, ...args) as Promise<T>;

const api: VocabApi = {
  vocabulary: { load: invoke("vocabulary:load") },
  words: {
    list: invoke("words:list"),
    create: invoke("words:create"),
    update: invoke("words:update"),
    delete: invoke("words:delete"),
  },
  tags: { list: invoke("tags:list"), create: invoke("tags:create") },
  recordings: {
    saveForWord: invoke("recordings:saveForWord"),
    getPlaybackUrl: invoke("recordings:getPlaybackUrl"),
    readForWord: invoke("recordings:readForWord"),
  },
};

contextBridge.exposeInMainWorld("vocabApi", api);
