const REQUIRED = [
  ["apiKey", "VITE_FIREBASE_API_KEY"],
  ["authDomain", "VITE_FIREBASE_AUTH_DOMAIN"],
  ["projectId", "VITE_FIREBASE_PROJECT_ID"],
  ["storageBucket", "VITE_FIREBASE_STORAGE_BUCKET"],
  ["messagingSenderId", "VITE_FIREBASE_MESSAGING_SENDER_ID"],
  ["appId", "VITE_FIREBASE_APP_ID"],
] as const;

const readEnv = (key: keyof ImportMetaEnv) =>
  typeof import.meta.env[key] === "string" ? import.meta.env[key].trim() : "";
const isSet = (v: string) => Boolean(v && v !== "replace-me");

export function getFirebaseWebConfig() {
  const entries = REQUIRED.map(([field, envKey]) => [field, envKey, readEnv(envKey)] as const);
  const missing = entries.filter(([, , v]) => !isSet(v)).map(([, envKey]) => envKey);
  if (missing.length) {
    throw new Error(
      `Firebase Web 配置缺失：${missing.join(", ")}。请复制 .env.example 到 .env.local 并填写 Firebase Web app config。`,
    );
  }
  const config = Object.fromEntries(entries.map(([field, , v]) => [field, v])) as Record<
    (typeof REQUIRED)[number][0],
    string
  > & {
    measurementId?: string;
  };
  const measurementId = readEnv("VITE_FIREBASE_MEASUREMENT_ID");
  return isSet(measurementId) ? { ...config, measurementId } : config;
}
