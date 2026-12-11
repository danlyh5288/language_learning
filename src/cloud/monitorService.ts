import { collection, getDocs, limit, query, where } from "firebase/firestore";
import { userTagsPath, userWordsPath } from "../../shared/firebaseSchema";
import type {
  HealthCheckResult,
  HealthService,
  HealthStatus,
  MonitorSnapshot,
  MonitorSubmitResult,
} from "../../shared/types";
import { errorCode, errorMessage } from "../../shared/vocabulary";
import { getActiveAuthUser, getRuntime, isCloudModeEnabled } from "./firebaseRuntime";
import { listQueued } from "./recordingUploadQueue";

export async function getMonitorSnapshot(): Promise<MonitorSnapshot> {
  const checkedAt = new Date().toISOString();
  let uid: string | null = null;

  const authCheck = await timedCheck("auth", async () => {
    const user = await getActiveAuthUser((await getRuntime()).auth);
    uid = user?.uid ?? null;
    if (!user) {
      return {
        status: isCloudModeEnabled() ? "down" : "unknown",
        message: isCloudModeEnabled()
          ? "cloud mode is enabled but no active auth user was found"
          : "no cloud user is signed in",
      };
    }
    await user.getIdToken(false);
    return { status: "ok", message: "active Firebase auth session" };
  });

  const queued = uid ? await listQueued(uid).catch(() => []) : [];
  const pending = queued.length;
  const failed = queued.filter((item) => Boolean(item.error)).length;

  const checks: HealthCheckResult[] = [
    authCheck,
    await timedCheck("firestore", async () => {
      if (!uid) return { status: "unknown", message: "Firestore check needs a signed-in user" };
      const { db } = await getRuntime();
      await Promise.all([
        getDocs(query(collection(db, userTagsPath(uid)), where("deletedAt", "==", null), limit(1))),
        getDocs(
          query(collection(db, userWordsPath(uid)), where("deletedAt", "==", null), limit(1)),
        ),
      ]);
      return { status: "ok", message: "user vocabulary collections are readable" };
    }),
    await timedCheck("storage", async () => {
      if (!uid) return { status: "unknown", message: "Storage check needs a signed-in user" };
      await getRuntime();
      if (!navigator.onLine) {
        return {
          status: "degraded",
          message: "browser reports offline; recording uploads will stay queued",
        };
      }
      if (failed) {
        return {
          status: "degraded",
          message: `${failed} recording upload${failed === 1 ? "" : "s"} previously failed`,
        };
      }
      if (pending) {
        return {
          status: "degraded",
          message: `${pending} recording upload${pending === 1 ? "" : "s"} waiting in the local queue`,
        };
      }
      return { status: "ok", message: "Storage SDK is initialized; no queued recording uploads" };
    }),
    await timedCheck("functions", async () => {
      const res = await fetchWithTimeout(`${(await getRuntime()).functionsBaseUrl}/monitorHealth`);
      return res.ok
        ? { status: "ok", message: "monitorHealth responded" }
        : {
            status: res.status >= 500 ? "down" : "degraded",
            message: `monitorHealth returned HTTP ${res.status}`,
            errorCode: `http-${res.status}`,
          };
    }),
    queueCheck(pending, failed),
  ];

  return {
    schemaVersion: 1,
    appVersion: import.meta.env.VITE_APP_VERSION?.trim() || "dev",
    platform: window.vocabApi ? "electron" : "web",
    checkedAt,
    mode: isCloudModeEnabled() && uid ? "cloud" : "local",
    uidHash: uid ? await hashUid(uid) : null,
    isOnline: navigator.onLine,
    pendingRecordingUploads: pending,
    failedRecordingUploads: failed,
    checks,
  };
}

export async function submitMonitorSnapshot(
  snapshot: MonitorSnapshot,
): Promise<MonitorSubmitResult> {
  const { auth, functionsBaseUrl } = await getRuntime();
  const user = await getActiveAuthUser(auth);
  if (!user) throw new Error("请先登录后再上报诊断");
  const res = await fetchWithTimeout(`${functionsBaseUrl}/monitorIngest`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${await user.getIdToken(false)}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(snapshot),
  });
  if (!res.ok) throw new Error(`诊断上报失败：HTTP ${res.status}`);
  return res.json().catch(() => ({ accepted: true })) as Promise<MonitorSubmitResult>;
}

async function timedCheck(
  service: HealthService,
  check: () => Promise<{ status: HealthStatus; message: string; errorCode?: string | null }>,
): Promise<HealthCheckResult> {
  const startedAt = performance.now();
  const checkedAt = new Date().toISOString();
  try {
    const result = await check();
    return {
      service,
      status: result.status,
      latencyMs: Math.max(0, Math.round(performance.now() - startedAt)),
      checkedAt,
      message: result.message,
      errorCode: result.errorCode ?? null,
    };
  } catch (caught) {
    return {
      service,
      status: "down",
      latencyMs: Math.max(0, Math.round(performance.now() - startedAt)),
      checkedAt,
      message: errorMessage(caught),
      errorCode: errorCode(caught),
    };
  }
}

function queueCheck(pending: number, failed: number): HealthCheckResult {
  const checkedAt = new Date().toISOString();
  if (failed) {
    return {
      service: "recordingQueue",
      status: "degraded",
      latencyMs: null,
      checkedAt,
      message: `${failed} recording upload${failed === 1 ? "" : "s"} failed`,
      errorCode: "recording-queue-failed",
    };
  }
  if (pending) {
    return {
      service: "recordingQueue",
      status: "degraded",
      latencyMs: null,
      checkedAt,
      message: `${pending} recording upload${pending === 1 ? "" : "s"} pending`,
      errorCode: "recording-queue-pending",
    };
  }
  return {
    service: "recordingQueue",
    status: "ok",
    latencyMs: null,
    checkedAt,
    message: "recording upload queue is empty",
    errorCode: null,
  };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 8000,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timeout);
  }
}

async function hashUid(uid: string): Promise<string> {
  if (crypto.subtle) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(uid));
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0"))
      .join("")
      .slice(0, 32);
  }
  let hash = 2166136261;
  for (let i = 0; i < uid.length; i++) hash = Math.imul(hash ^ uid.charCodeAt(i), 16777619);
  return `fnv-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}
