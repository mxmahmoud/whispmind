// The instance's own name and logo, set by administrators ("Administration › Branding").

/** The longest name administrators may give the app. */
export const APP_NAME_MAX = 40;

/**
 * Where people using this server can get its source code (GNU AGPL v3, section 13). The app links to it under the
 * sign-in card and in the sidebar. If you run a modified version, point this at the source code of your version.
 */
export const SOURCE_CODE_URL = "https://github.com/mxmahmoud/whispmind";

/** The largest logo accepted, in bytes. */
export const LOGO_MAX_BYTES = 1024 * 1024;

/** What every page (signed in or not) needs to show the instance's name and logo. */
export interface Branding {
  /** The name to show: the custom one, or "Whispmind". */
  name: string;
  /** Whether administrators changed the name. */
  customName: boolean;
  /** The custom logo (versioned, so browsers may keep it), or null for Whispmind's. */
  logoUrl: string | null;
}
