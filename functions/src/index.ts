import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { logger } from "firebase-functions";
import { defineSecret } from "firebase-functions/params";
import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import { onRequest } from "firebase-functions/v2/https";
import { createHash } from "node:crypto";
import Stripe from "stripe";

initializeApp();

const stripeWebhookSecret = defineSecret("STRIPE_WEBHOOK_SECRET");
const stripeSecretKey = defineSecret("STRIPE_SECRET_KEY");

const HEALTH_SERVICES = new Set(["auth", "firestore", "storage", "functions", "recordingQueue"]);
const HEALTH_STATUSES = new Set(["ok", "degraded", "down", "unknown"]);
const CLOUD_MODES = new Set(["local", "cloud"]);
const CLIENT_PLATFORMS = new Set(["electron", "web"]);
const SUBSCRIPTION_EVENTS = new Set([
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
]);

export const stripeWebhook = onRequest(
  { secrets: [stripeWebhookSecret, stripeSecretKey], cors: false },
  async (req, res) => {
    if (req.method !== "POST") return void res.status(405).send("Method not allowed");
    const signature = req.header("stripe-signature");
    if (!signature) return void res.status(400).send("Missing Stripe signature");

    let event: Stripe.Event;
    try {
      event = new Stripe(stripeSecretKey.value()).webhooks.constructEvent(
        req.rawBody,
        signature,
        stripeWebhookSecret.value(),
      );
    } catch (caught) {
      logger.warn("Rejected Stripe webhook", caught);
      return void res.status(400).send("Invalid Stripe signature");
    }

    if (SUBSCRIPTION_EVENTS.has(event.type)) {
      const sub = event.data.object as Stripe.Subscription & { metadata: { firebaseUid?: string } };
      const uid = sub.metadata.firebaseUid;
      if (!uid) {
        logger.warn("Stripe subscription missing firebaseUid metadata", { subscriptionId: sub.id });
        return void res.status(200).send("Ignored subscription without firebaseUid");
      }
      const periodEnd = sub.items.data[0]?.current_period_end ?? null;
      await getFirestore()
        .doc(`users/${uid}/entitlements/cloudSync`)
        .set(
          {
            active: sub.status === "active" || sub.status === "trialing",
            source: "stripe",
            stripeSubscriptionId: sub.id,
            updatedAt: new Date().toISOString(),
            expiresAt: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
          },
          { merge: true },
        );
    }
    res.status(200).send("ok");
  },
);

export const cleanupReplacedRecording = onDocumentUpdated(
  "users/{uid}/words/{wordId}",
  async (event) => {
    const beforePath = event.data?.before.data()?.recording?.storagePath as string | undefined;
    const afterPath = event.data?.after.data()?.recording?.storagePath as string | undefined;
    if (!beforePath || beforePath === afterPath) return;
    try {
      await getStorage().bucket().file(beforePath).delete({ ignoreNotFound: true });
    } catch (caught) {
      logger.warn("Failed to delete replaced recording", { beforePath, error: caught });
    }
  },
);

export const monitorHealth = onRequest({ cors: true }, (req, res) => {
  if (req.method !== "GET")
    return void res.status(405).json({ ok: false, error: "Method not allowed" });
  res.status(200).json({
    ok: true,
    checkedAt: new Date().toISOString(),
    version: process.env.K_REVISION ?? "local",
  });
});

export const monitorIngest = onRequest({ cors: true }, async (req, res) => {
  if (req.method !== "POST")
    return void res.status(405).json({ accepted: false, error: "Method not allowed" });
  const token = (req.header("authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token)
    return void res.status(401).json({ accepted: false, error: "Missing Firebase bearer token" });

  let uid: string;
  try {
    uid = (await getAuth().verifyIdToken(token)).uid;
  } catch (caught) {
    logger.warn("Rejected monitor ingest request with invalid token", { error: caught });
    return void res.status(401).json({ accepted: false, error: "Invalid Firebase bearer token" });
  }

  const config = openObserveConfig();
  if (!config) return void res.status(200).json({ accepted: false, reason: "not_configured" });
  if (Buffer.byteLength(JSON.stringify(req.body ?? {}), "utf8") > 50_000) {
    return void res.status(413).json({ accepted: false, error: "Payload too large" });
  }

  try {
    const ingestRes = await fetch(`${config.endpoint}/api/${config.org}/${config.stream}/_json`, {
      method: "POST",
      headers: {
        authorization: `Basic ${Buffer.from(`${config.username}:${config.password}`).toString("base64")}`,
        "content-type": "application/json",
      },
      body: JSON.stringify([sanitizeMonitorSnapshot(req.body, uid)]),
    });
    if (!ingestRes.ok) {
      const body = await ingestRes.text().catch(() => "");
      logger.warn("OpenObserve monitor ingest failed", {
        status: ingestRes.status,
        body: body.slice(0, 500),
      });
      return void res
        .status(502)
        .json({ accepted: false, error: `OpenObserve returned HTTP ${ingestRes.status}` });
    }
  } catch (caught) {
    logger.warn("OpenObserve monitor ingest request failed", { error: caught });
    return void res.status(502).json({ accepted: false, error: "OpenObserve request failed" });
  }
  res.status(200).json({ accepted: true });
});

function openObserveConfig() {
  const endpoint = process.env.OPENOBSERVE_ENDPOINT?.trim().replace(/\/+$/, "");
  const org = safeSegment(process.env.OPENOBSERVE_ORG ?? "default");
  const stream = safeSegment(process.env.OPENOBSERVE_STREAM ?? "pronunciation_vault_health");
  const username = process.env.OPENOBSERVE_USERNAME?.trim() ?? "";
  const password = process.env.OPENOBSERVE_PASSWORD?.trim() ?? "";
  return endpoint && /^https?:\/\//.test(endpoint) && org && stream && username && password
    ? { endpoint, org, stream, username, password }
    : null;
}

function sanitizeMonitorSnapshot(raw: unknown, uid: string): Record<string, unknown> {
  const input = asRecord(raw);
  const now = new Date().toISOString();
  const checks = Array.isArray(input.checks)
    ? input.checks.slice(0, 10).map((c) => {
        const item = asRecord(c);
        return {
          service: enumVal(item.service, HEALTH_SERVICES, "functions"),
          status: enumVal(item.status, HEALTH_STATUSES, "unknown"),
          latencyMs: item.latencyMs === null ? null : clampInt(item.latencyMs, 0, 60_000),
          checkedAt: isoDate(item.checkedAt) ?? new Date().toISOString(),
          message: safeText(item.message, 160, ""),
          errorCode: item.errorCode === null ? null : safeText(item.errorCode, 80, null),
        };
      })
    : [];
  const statuses = checks.map((c) => c.status);
  const overallStatus =
    (["down", "degraded", "unknown"] as const).find((s) => statuses.includes(s)) ?? "ok";

  return {
    schemaVersion: 1,
    receivedAt: now,
    checkedAt: isoDate(input.checkedAt) ?? now,
    appVersion: safeText(input.appVersion, 40, "unknown"),
    platform: enumVal(input.platform, CLIENT_PLATFORMS, "web"),
    mode: enumVal(input.mode, CLOUD_MODES, "local"),
    uidHash: createHash("sha256").update(uid).digest("hex").slice(0, 32),
    isOnline: Boolean(input.isOnline),
    pendingRecordingUploads: clampInt(input.pendingRecordingUploads, 0, 10_000),
    failedRecordingUploads: clampInt(input.failedRecordingUploads, 0, 10_000),
    overallStatus,
    checks,
  };
}

const asRecord = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const safeSegment = (v: string) => (/^[a-zA-Z0-9_-]+$/.test(v.trim()) ? v.trim() : null);
const enumVal = (v: unknown, allowed: Set<string>, fallback: string) =>
  typeof v === "string" && allowed.has(v) ? v : fallback;
const safeText = (v: unknown, max: number, fallback: string | null) =>
  typeof v === "string"
    ? v
        .replace(/[\r\n\t]+/g, " ")
        .trim()
        .slice(0, max) || fallback
    : fallback;
const clampInt = (v: unknown, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : min;
const isoDate = (v: unknown) =>
  typeof v === "string" && Number.isFinite(Date.parse(v))
    ? new Date(Date.parse(v)).toISOString()
    : null;
