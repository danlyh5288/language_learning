import { version } from "../../package.json";

export const APP_VERSION = import.meta.env.VITE_APP_VERSION?.trim() || version;

export function formatAppVersion(value: string): string {
  return value.startsWith("v") ? value : `v${value}`;
}
