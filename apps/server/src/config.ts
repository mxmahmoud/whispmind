import path from "node:path";
import { RELEASES_URL } from "@whispmind/shared";
import { s3SettingsFromEnv, type S3Settings } from "./s3.js";

export interface Config {
  port: number;
  host: string;
  dataDir: string;
  appUrl: string;
  appSecret: string;
  /** Directory holding the built web app, served as static files. Optional in dev. */
  webDir: string | null;
  isProduction: boolean;
  maxUploadMb: number;
  /** Largest import from files (all the files sent together, archives included), in MB. */
  importMaxMb: number;
  /** Notion's API, for imports. Changed in tests only. */
  notionApiUrl: string;
  /** Pause between two requests to Notion (it allows about 3 per second). */
  notionRequestInterval: number;
  /** Gives each new user a demo page (on their first visit). Off with DEMO_PAGE=false. */
  demoPage?: boolean;
  /**
   * Whether the server looks for new Whispmind releases, to tell administrators, where the environment says so: "off" with
   * UPDATE_CHECK=false, else "on" where UPDATE_CHECK_URL is set. Null leaves it to their setting (updateCheck).
   */
  updateCheck?: "on" | "off" | null;
  /** Where the latest release is read from: UPDATE_CHECK_URL, an address that answers as GitHub's API does, or this project's releases. */
  updateCheckUrl?: string;
  /**
   * Which reverse proxies are believed about the visitor's address (X-Forwarded-For…): true (any), false (none), or
   * a list of addresses and ranges. TRUST_PROXY; by default, proxies on the same machine or the local network.
   */
  trustProxy?: boolean | string;
  /** Sends a Content-Security-Policy with the interface. Off with CONTENT_SECURITY_POLICY=off. */
  contentSecurityPolicy?: boolean;
  /** Lets administrators install and remove plugins (.zip) from the interface. Off with PLUGIN_INSTALL=off. */
  pluginInstall?: boolean;
  /**
   * Set by the desktop app when it runs Whispmind on the computer (WHISPMIND_DESKTOP_TOKEN, at least 32 characters): the
   * app signs its user in without a password (`routes/desktop.ts`). Never set on a server.
   */
  desktop?: { token: string; userName: string } | null;
  /** Attached files in an S3-compatible bucket (FILES_S3_*) rather than in the data folder. */
  files?: S3Settings | null;
  /** Unused single-use upload addresses one person may hold at once (UPLOAD_URLS_MAX, default 20). */
  uploadUrlLimit?: number;
  /** Uploads per minute accepted on single-use addresses, per client address (UPLOAD_RATE_LIMIT, default 30). */
  uploadRatePerMinute?: number;
  bulkRetentionDays?: number;
  bulkMaintenance?: boolean;
}

/** Proxies trusted by default: on the server itself or its private network (a public visitor can't pose as one). */
export const DEFAULT_TRUST_PROXY = "loopback, linklocal, uniquelocal";

function trustProxy(value: string | undefined): boolean | string {
  const v = value?.trim();
  if (!v) return DEFAULT_TRUST_PROXY;
  if (/^(true|yes|on|all)$/i.test(v)) return true;
  if (/^(false|no|off|none|0)$/i.test(v)) return false;
  return v;
}

const EXAMPLE_SECRETS = new Set([
  "replace-me-with-a-long-random-string",
  "dev-secret-do-not-use-in-production",
  "remplacez-moi-par-une-longue-chaine-aleatoire",
  "collez-ici-une-longue-chaine-aleatoire",
]);

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const isProduction = env.NODE_ENV === "production";
  const appSecret = env.APP_SECRET ?? (isProduction ? "" : "dev-secret-do-not-use-in-production");
  if (appSecret.length < 16) {
    throw new Error("APP_SECRET must be set and be at least 16 characters long.");
  }
  // The values written in the examples are public: a server must never run with one.
  if (isProduction && EXAMPLE_SECRETS.has(appSecret)) {
    throw new Error("APP_SECRET still holds the example value. Replace it with a random string (openssl rand -hex 32).");
  }
  const port = Number(env.PORT ?? 3000);
  const updateCheckUrl = env.UPDATE_CHECK_URL?.trim() ?? "";
  return {
    port,
    host: env.HOST ?? "0.0.0.0",
    dataDir: path.resolve(env.DATA_DIR ?? "./data"),
    appUrl: (env.APP_URL ?? `http://localhost:${port}`).replace(/\/+$/, ""),
    appSecret,
    webDir: env.WEB_DIR ? path.resolve(env.WEB_DIR) : null,
    isProduction,
    maxUploadMb: Number(env.MAX_UPLOAD_MB ?? 50),
    importMaxMb: importMaxMb(env.IMPORT_MAX_MB),
    notionRequestInterval: Number(env.NOTION_REQUEST_INTERVAL ?? 340),
    demoPage: env.DEMO_PAGE !== "false",
    updateCheck: /^(off|false|no|0)$/i.test(env.UPDATE_CHECK?.trim() ?? "") ? "off" : updateCheckUrl ? "on" : null,
    updateCheckUrl: updateCheckUrl || RELEASES_URL,
    trustProxy: trustProxy(env.TRUST_PROXY),
    contentSecurityPolicy: !/^(off|false|no|0)$/i.test(env.CONTENT_SECURITY_POLICY?.trim() ?? ""),
    pluginInstall: !/^(off|false|no|0)$/i.test(env.PLUGIN_INSTALL?.trim() ?? ""),
    notionApiUrl: (env.NOTION_API_URL ?? "https://api.notion.com").replace(/\/+$/, ""),
    desktop: desktopConfig(env),
    files: s3SettingsFromEnv(env),
    uploadUrlLimit: limit(env, "UPLOAD_URLS_MAX", 20, 1000),
    uploadRatePerMinute: limit(env, "UPLOAD_RATE_LIMIT", 30, 10_000),
    bulkRetentionDays: Number(env.BULK_RECEIPT_RETENTION_DAYS ?? 90),
    bulkMaintenance: env.BULK_RECEIPT_MAINTENANCE === "true",
  };
}

/** IMPORT_MAX_MB in megabytes. What is no number ("500m") counts as unset: compared with it, every import would be too large. */
function importMaxMb(raw: string | undefined): number {
  const mb = raw?.trim() ? Number(raw) : NaN;
  return Number.isFinite(mb) && mb >= 0 ? mb : 500;
}

/** A whole number from 1 to `max`; the default when unset. A wrong value stops the start rather than being ignored. */
function limit(env: NodeJS.ProcessEnv, name: string, fallback: number, max: number): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > max) throw new Error(`${name} must be a whole number from 1 to ${max}.`);
  return n;
}

function desktopConfig(env: NodeJS.ProcessEnv): Config["desktop"] {
  const token = env.WHISPMIND_DESKTOP_TOKEN?.trim();
  if (!token) return null;
  if (token.length < 32) throw new Error("WHISPMIND_DESKTOP_TOKEN must be at least 32 characters long.");
  return { token, userName: env.WHISPMIND_DESKTOP_USER?.trim() || "Whispmind" };
}
