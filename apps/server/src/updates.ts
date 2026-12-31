import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** "3.1.0" from "v3.1.0", "3.1.0-beta.1"…; null when it isn't a version. */
export function parseVersion(
  v: string | undefined | null,
): [number, number, number] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(v?.trim() ?? "");
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

export function isNewer(candidate: string, than: string): boolean {
  const a = parseVersion(candidate);
  const b = parseVersion(than);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i]! > b[i]!;
  return false;
}

/**
 * The running version: the image's (WHISPMIND_VERSION, set from the release tag; NOOTION_VERSION, its name before the
 * rename, is still read), or else the one in package.json followed by "-dev" (development, or an image built from a
 * branch).
 */
export function currentVersion(): string {
  const env = process.env.WHISPMIND_VERSION ?? process.env.NOOTION_VERSION;
  if (parseVersion(env)) return env!.replace(/^v/, "");
  try {
    const pkg = path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      "..",
      "package.json",
    );
    const version = (
      JSON.parse(fs.readFileSync(pkg, "utf8")) as { version?: string }
    ).version;
    if (parseVersion(version)) return `${version}-dev`;
  } catch {
    // No package.json next to the code.
  }
  return "dev";
}

export interface LatestRelease {
  version: string;
  url: string;
  publishedAt: string | null;
}

const EVERY_MS = 12 * 3600_000;
/** The most bytes of an answer that are read: GitHub's holds the notes of the release and its files, a few hundred thousand at most. */
const MAX_ANSWER = 2 * 1024 * 1024;

async function readAnswer(res: Response): Promise<unknown> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of res.body ?? []) {
    if ((size += chunk.length) > MAX_ANSWER) throw new Error("The answer is too long");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

/**
 * Asks an address for the latest release while that is on, for administrators: as it is turned on, a little after the server
 * starts, and twice a day. Nothing is sent of the server, not even its version, and nothing is installed.
 */
export function createUpdates(opts: {
  /** Whether it is on now, by the environment or the setting. */
  enabled: () => boolean;
  url: string;
  log: { warn: (o: unknown, msg: string) => void };
}) {
  let latest: LatestRelease | null = null;
  let checkedAt: Date | null = null;
  let failed = false;
  let on = false;
  let soon: NodeJS.Timeout | undefined;
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> | null = null;

  async function check(): Promise<void> {
    if (!opts.enabled()) return;
    running ??= (async () => {
      try {
        const res = await fetch(opts.url, {
          headers: {
            accept: "application/vnd.github+json",
            "user-agent": "Whispmind update check",
          },
          signal: AbortSignal.timeout(15_000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = (await readAnswer(res)) as {
          tag_name?: string;
          html_url?: string;
          published_at?: string;
          draft?: boolean;
          prerelease?: boolean;
        };
        // Turned off meanwhile.
        if (!on) return;
        if (
          body.tag_name &&
          parseVersion(body.tag_name) &&
          !body.draft &&
          !body.prerelease
        ) {
          latest = {
            version: body.tag_name.replace(/^v/, ""),
            // It becomes a link.
            url: /^https?:\/\//i.test(body.html_url ?? "") ? body.html_url! : "",
            publishedAt: body.published_at ?? null,
          };
        }
        checkedAt = new Date();
        failed = false;
      } catch (err) {
        failed = on;
        opts.log.warn({ err }, "Couldn't check for a new Whispmind release");
      } finally {
        running = null;
      }
    })();
    return running;
  }

  function stop() {
    on = false;
    clearTimeout(soon);
    clearInterval(timer);
    latest = checkedAt = null;
    failed = false;
  }

  /** Begins or ends as the setting says by now. `wait`: how long until it asks for the first time (ms). */
  function follow(wait = 0) {
    if (opts.enabled() === on) return;
    if (on) return stop();
    on = true;
    if (wait) soon = setTimeout(() => void check(), wait).unref();
    else void check();
    timer = setInterval(() => void check(), EVERY_MS).unref();
  }

  return {
    // A little after start, so that it never slows it down.
    start: () => follow(10_000),
    follow: () => follow(),
    stop,
    check,
    enabled: opts.enabled,
    latest: () => latest,
    checkedAt: () => checkedAt,
    failed: () => failed,
  };
}

export type Updates = ReturnType<typeof createUpdates>;
