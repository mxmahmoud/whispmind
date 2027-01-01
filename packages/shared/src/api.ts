import { z } from "zod";

/**
 * The tools of the MCP server by what they are for (mcp-groups.ts on the server), chosen for each connection that may write: an agent works
 * better with few. That is no limit of what the token may do.
 */
export const TOOL_GROUPS = ["pages", "databases", "dashboards", "routines", "bulk"] as const;
export type ToolGroup = (typeof TOOL_GROUPS)[number];
const toolGroups = z.array(z.enum(TOOL_GROUPS)).min(1).max(TOOL_GROUPS.length).nullable();

/** A personal API token, as listed in "My account" (the token itself is only shown once). */
export interface ApiToken {
  id: string;
  name: string;
  /** The token's first characters, to recognise it. */
  prefix: string;
  /** The spaces it can reach. */
  workspaceIds: string[];
  readOnly: boolean;
  /** The groups of tools an agent is offered with it; null for all of them, those of later versions too. A token that only reads has all that read. */
  toolGroups: ToolGroup[] | null;
  /** An agent works with it while nobody is there: the person isn't asked before what can't be undone, and the agent's word is enough. */
  unattended: boolean;
  /** Given to an app connected with OAuth (such as a Claude connector), which renews it by itself. */
  app: boolean;
  /** Where the address is by which that app says who it is: the name is its own word, and may be that of another one. */
  appHost?: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

/** Every personal token starts with this. */
export const API_TOKEN_PREFIX = "nt_";

export const createApiTokenInput = z.object({
  name: z.string().trim().min(1).max(100),
  workspaceIds: z.array(z.string().min(1)).min(1).max(100),
  readOnly: z.boolean(),
  /** Left out: all. */
  toolGroups: toolGroups.optional(),
  /** Days before it stops working, or null for never. */
  expiresInDays: z.number().int().min(1).max(3650).nullable(),
});
export type CreateApiTokenInput = z.infer<typeof createApiTokenInput>;

/** What can be changed of a token that is there: what an agent is offered and whether the person is asked, not what it may do. */
export const updateApiTokenInput = z.object({ toolGroups: toolGroups.optional(), unattended: z.boolean().optional() }).strict();
export type UpdateApiTokenInput = z.infer<typeof updateApiTokenInput>;

/** Something an app or agent changed with one of the user's tokens. */
export interface AgentActivity {
  id: string;
  /** The token's name. */
  agent: string;
  action: AgentAction;
  pageId: string | null;
  /** The page or row as it is now; null when it was deleted for good or is out of reach. */
  pageTitle: string | null;
  pageIcon: string | null;
  createdAt: string;
}

export const AGENT_ACTIONS = [
  "page.create",
  "page.update",
  "page.trash",
  "page.move",
  "page.restore",
  "page.template",
  "page.restoreVersion",
  "content.replace",
  "content.append",
  "file.upload",
  "file.delete",
  "database.create",
  "database.update",
  "row.create",
  "row.update",
  "row.trash",
  "comment.add",
  "comment.resolve",
  "comment.update",
  "comment.delete",
  "task.check",
  "reminder.add",
  "reminder.done",
  "recurrence.set",
  "recurrence.remove",
] as const;
export type AgentAction = (typeof AGENT_ACTIONS)[number];

/** Read and read-write access asked by apps connecting with OAuth. */
export const OAUTH_SCOPES = ["read", "write"] as const;

/** The longest id of an app: some are an address (app-documents.ts). */
export const OAUTH_CLIENT_ID_MAX = 2000;

export const oauthAuthorizeInput = z.object({
  clientId: z.string().min(1).max(OAUTH_CLIENT_ID_MAX),
  redirectUri: z.string().min(1).max(2000),
  codeChallenge: z.string().min(43).max(128),
  state: z.string().max(2000).optional(),
  workspaceIds: z.array(z.string().min(1)).min(1).max(100),
  readOnly: z.boolean(),
  toolGroups: toolGroups.optional(),
});
export type OauthAuthorizeInput = z.infer<typeof oauthAuthorizeInput>;
