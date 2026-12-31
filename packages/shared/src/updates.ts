/** Whether a newer Whispmind is out, for administrators. */
export interface UpdateStatus {
  /** The running version, e.g. "3.1.0", or "3.1.0-dev" outside a release image. */
  current: string;
  /** Whether the server looks: by the setting (updateCheck, off at first), unless the environment decides (`fixed`). */
  checking: boolean;
  /** UPDATE_CHECK_URL is set on the server ("on"), or UPDATE_CHECK=false ("off"): the setting counts for nothing then. */
  fixed: "on" | "off" | null;
  /** The address that is asked, or would be. */
  address: string;
  checkedAt: string | null;
  /** The last time it was asked, nothing came of it. */
  failed: boolean;
  latest: { version: string; url: string; publishedAt: string | null } | null;
  available: boolean;
  /** The administrator asked not to be told about this version again. */
  dismissed: boolean;
}

/** One release of CHANGELOG.md. */
export interface ReleaseNotes {
  version: string;
  /** "2026-11-03", or null when the changelog doesn't say. */
  date: string | null;
  /** The release's section of the changelog, in Markdown (### headings and lists). */
  markdown: string;
}

/** The "What's new" window: the releases this user hasn't seen yet, newest first; empty when there is nothing new. */
export interface WhatsNew {
  /** The running version, only when there are releases to show; "" otherwise. */
  version: string;
  releases: ReleaseNotes[];
}
