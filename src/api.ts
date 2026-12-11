import type {
  AuthState,
  HealthCheckResult,
  HealthStatus,
  MonitorSnapshot,
  VocabApi,
} from "../shared/types";
import { createLocalCloudStatus } from "../shared/vocabulary";
import { createPreviewApi } from "./previewApi";

const CLOUD_MODE_KEY = "pronunciation-vault-cloud-mode";
const baseApi = window.vocabApi ?? createPreviewApi();
let cloudApiPromise: Promise<VocabApi> | null = null;

export const api: VocabApi =
  import.meta.env.MODE === "test" ? baseApi : createLazyFirebaseApi(baseApi);
export const isElectronRuntime = Boolean(window.vocabApi);

function createLazyFirebaseApi(localApi: VocabApi): VocabApi {
  const isCloud = () => localStorage.getItem(CLOUD_MODE_KEY) === "cloud";
  const getCloud = () =>
    (cloudApiPromise ??= import("./firebaseCloudApi").then((module) =>
      module.createFirebaseAwareApi(localApi),
    ));
  const pick = async <T>(fn: (target: VocabApi) => Promise<T>) =>
    fn(isCloud() ? await getCloud() : localApi);
  const callAuth = async (fn: (auth: NonNullable<VocabApi["auth"]>) => Promise<AuthState>) => {
    const cloud = await getCloud();
    return cloud.auth ? fn(cloud.auth) : { user: null };
  };
  const requireCloud = async <T>(fn: (cloud: VocabApi) => Promise<T> | undefined, err: string) =>
    (await fn(await getCloud())) ?? Promise.reject(new Error(err));

  return {
    vocabulary: { load: () => pick((target) => target.vocabulary.load()) },
    words: {
      list: (filters) => pick((target) => target.words.list(filters)),
      create: (input) => pick((target) => target.words.create(input)),
      update: (id, input) => pick((target) => target.words.update(id, input)),
      delete: (id) => pick((target) => target.words.delete(id)),
    },
    tags: {
      list: () => pick((target) => target.tags.list()),
      create: (name) => pick((target) => target.tags.create(name)),
    },
    recordings: {
      saveForWord: (input) => pick((target) => target.recordings.saveForWord(input)),
      getPlaybackUrl: (id) => pick((target) => target.recordings.getPlaybackUrl(id)),
      readForWord: async (id) => (await localApi.recordings.readForWord?.(id)) ?? null,
    },
    auth: {
      getState: () => callAuth((auth) => auth.getState()),
      signIn: (input) => callAuth((auth) => auth.signIn(input)),
      signUp: (input) => callAuth((auth) => auth.signUp(input)),
      sendVerificationEmail: () => callAuth((auth) => auth.sendVerificationEmail()),
      signOut: () => callAuth((auth) => auth.signOut()),
    },
    cloudSync: {
      getStatus: async () =>
        !isCloud() && !cloudApiPromise
          ? createLocalCloudStatus(navigator.onLine)
          : ((await (await getCloud()).cloudSync?.getStatus()) ??
            createLocalCloudStatus(navigator.onLine)),
      enable: () => requireCloud((cloud) => cloud.cloudSync?.enable(), "云同步不可用"),
      disable: () => requireCloud((cloud) => cloud.cloudSync?.disable(), "云同步不可用"),
      refresh: () => requireCloud((cloud) => cloud.cloudSync?.refresh(), "云同步不可用"),
      subscribe: async (listener) =>
        (await (await getCloud()).cloudSync?.subscribe?.(listener)) ?? (() => undefined),
    },
    monitor: {
      getSnapshot: async () =>
        !isCloud() && !cloudApiPromise
          ? localMonitorSnapshot()
          : ((await (await getCloud()).monitor?.getSnapshot()) ?? localMonitorSnapshot()),
      submitSnapshot: (snapshot) =>
        requireCloud((cloud) => cloud.monitor?.submitSnapshot(snapshot), "诊断上报不可用"),
    },
  };
}

function localMonitorSnapshot(): MonitorSnapshot {
  const checkedAt = new Date().toISOString();
  const check = (
    service: HealthCheckResult["service"],
    status: HealthStatus,
    message: string,
  ): HealthCheckResult => ({
    service,
    status,
    latencyMs: null,
    checkedAt,
    message,
    errorCode: null,
  });

  return {
    schemaVersion: 1,
    appVersion: import.meta.env.VITE_APP_VERSION?.trim() || "dev",
    platform: window.vocabApi ? "electron" : "web",
    checkedAt,
    mode: "local",
    uidHash: null,
    isOnline: navigator.onLine,
    pendingRecordingUploads: 0,
    failedRecordingUploads: 0,
    checks: [
      check("auth", "unknown", "no cloud user is signed in"),
      check("firestore", "unknown", "cloud sync is not active"),
      check("storage", "unknown", "cloud sync is not active"),
      check("functions", "unknown", "cloud sync is not active"),
      check("recordingQueue", "ok", "recording upload queue is empty"),
    ],
  };
}
