/**
 * The sections of Administration, each a page at /admin/<id>. Kept without React and without imports of the app, so that
 * a section can link to another one without importing the page that draws them all.
 */

/** In the order of the menu. None may be "setup": /admin/setup is the setup assistant. */
export const ADMIN_SECTIONS = [
  "users",
  "groups",
  "guests",
  "invite",
  "backups",
  "mail",
  "sso",
  "branding",
  "covers",
  "fonts",
  "templates",
  "sites",
  "forms",
  "ai",
  "security",
  "activity",
  "plugins",
] as const;

export type AdminSectionId = (typeof ADMIN_SECTIONS)[number];

/** Where a section lives. */
export const adminPath = (id: AdminSectionId) => `/admin/${id}`;

/**
 * What an address of Administration stands for: the section to show, or where to go instead. `section` is what the
 * address has after /admin, `hash` what it has after it (#sso).
 */
export function adminTarget(section: string | undefined, hash: string): { show: AdminSectionId } | { redirect: string } {
  if (section === undefined) {
    // Links from before each section had a page of its own (/admin#sso) still lead to it.
    const old = ADMIN_SECTIONS.find((id) => hash === `#${id}`);
    return old ? { redirect: adminPath(old) } : { show: "users" };
  }
  const known = ADMIN_SECTIONS.find((id) => id === section);
  return known ? { show: known } : { redirect: "/admin" };
}
