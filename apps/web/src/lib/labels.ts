import { currentLocale, intlLocale, t, type PageRole, type WorkspaceRole, type WorkspaceSummary } from "@whispmind/shared";

export const pageRoleLabel = (role: PageRole) =>
  ({ full: t("role.page.full"), editor: t("role.page.editor"), commenter: t("role.page.commenter"), viewer: t("role.page.viewer") })[role];

export const workspaceRoleLabel = (role: WorkspaceRole) =>
  ({ owner: t("role.workspace.owner"), editor: t("role.workspace.editor"), commenter: t("role.workspace.commenter"), viewer: t("role.workspace.viewer") })[role];

/** A role in brackets behind a name: with a small letter, but for German, whose nouns keep their capital ("Bearbeiter"). */
export const inBrackets = (role: string) => (currentLocale() === "de" ? role : role.toLocaleLowerCase(intlLocale()));

/** The personal space is named in the reader's language, whatever it was called when created. */
export const workspaceName = (ws: Pick<WorkspaceSummary, "kind" | "name">) => (ws.kind === "personal" ? t("workspace.personal") : ws.name);
