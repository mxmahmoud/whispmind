import { z } from "zod";
import { APP_NAME_MAX } from "./branding.js";
import { FILE_IMPORT_MB_MAX } from "./import-files.js";
import { CUSTOM_FONTS_MAX, customFontSchema, fontIdSchema } from "./fonts.js";

/** Entries of the AI web domain lists (aiWebAllow, aiWebDeny), and how long each may be. */
export const AI_WEB_ENTRIES_MAX = 200;
export const AI_WEB_ENTRY_MAX = 300;
/** A domain as administrators type it ("example.org", "*.example.org", an address): the server checks it reads as one. */
const aiWebEntry = z.string().trim().min(1).max(AI_WEB_ENTRY_MAX);

/** Choices administrators make for the whole server ("Administration › Security"). */
export const instanceSettingsInput = z.object({
  /** Webhook steps of buttons and automations call their address. Off: the server calls none, and such a step fails. */
  webhooks: z.boolean().default(true),
  /** Lets button webhooks call addresses of the server's own network (Home Assistant, n8n at home…). */
  webhookPrivateNetworks: z.boolean().default(false),
  /**
   * Image imports: editors, their tokens and agents (MCP `import_images_from_urls`) may have the server download images
   * from addresses into database rows. Off: the server refuses them and fetches nothing.
   */
  imageImports: z.boolean().default(false),
  /** Hosts image imports may download from (a name also allows its subdomains). Empty: any public host. */
  imageImportHosts: z
    .array(
      z
        .string()
        .trim()
        .toLowerCase()
        .max(253)
        .regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/),
    )
    .max(50)
    .default([]),
  /**
   * Apps and agents that connect may identify themselves by an address (app-documents.ts): the server loads the document there when
   * somebody is asked to allow one. Off: it loads none, and apps register instead.
   */
  appDocuments: z.boolean().default(true),
  /**
   * Attached files that nothing has shown for 7 days (deleted blocks, emptied cells, images dropped before they were
   * placed) are deleted on their own (attachment-uses.ts). Off: files stay until someone deletes them.
   */
  deleteUnusedFiles: z.boolean().default(true),
  /** Megabytes that people may send at once in an import from files. Null: what the server was started with (IMPORT_MAX_MB, 500). */
  importMaxMb: z.number().int().min(1).max(FILE_IMPORT_MB_MAX).nullable().default(null),
  /** People outside the team can be invited on a page as guests. Off: no new guests, and guests can't sign in. */
  allowGuests: z.boolean().default(true),
  /** How many days the activity log keeps its lines; 0 keeps them for ever. */
  auditRetentionDays: z.number().int().min(0).max(3650).default(365),
  /** The first administrator hasn't finished (or skipped) the setup assistant yet: Administration offers to resume it. */
  setupPending: z.boolean().default(false),
  /** The name shown instead of "Whispmind" (sidebar, sign-in page, browser tab, e-mails); empty keeps "Whispmind". */
  appName: z.string().trim().max(APP_NAME_MAX).default(""),
  /** The custom logo's file, in the data folder's "branding" directory; null keeps Whispmind's. Set by its own routes. */
  logo: z
    .string()
    .regex(/^logo-[a-f0-9]+\.(png|jpg|webp|gif|svg)$/)
    .nullable()
    .default(null),
  /** The font of pages that don't choose their own ("Administration › Fonts"). */
  pageFont: fontIdSchema.default("sans"),
  /** The fonts administrators added for pages. Changed through their own routes (routes/fonts.ts). */
  customFonts: z.array(customFontSchema).max(CUSTOM_FONTS_MAX).default([]),
  /** The template gallery ("Administration › Templates"): off, empty pages only offer the templates of the spaces. */
  templateGallery: z.boolean().default(true),
  /** The gallery offers the ready-made templates that come with Whispmind (project tracking, CRM…). */
  builtinTemplates: z.boolean().default(true),
  /** Pages may be published as mini-sites ("Administration › Mini-sites"). Off: their links show plain public pages. */
  publicSites: z.boolean().default(true),
  /** Mini-sites may have a domain of their own, pointed at this server. */
  siteDomains: z.boolean().default(true),
  /** Databases may have a public form ("Administration › Forms"). Off: their links say the form is unavailable. */
  databaseForms: z.boolean().default(true),
  /** The weather widget: the server asks Open-Meteo for the forecasts of the places pages show. Off: no request is made. */
  weather: z.boolean().default(false),
  /** Tells administrators when a new version of Whispmind is out: the server asks for it (updates.ts). Off: no request is made. */
  updateCheck: z.boolean().default(false),
  /**
   * AI runs ("Administration › AI"): the assistant may work on a question in steps on the server (several model calls,
   * see ai-runs.ts). Off: no run starts, those not finished are cancelled, and the routes of runs answer 404. Which
   * service and model, and its key, are the assistant plugin's settings.
   */
  aiRuns: z.boolean().default(false),
  /** Automations may have an `ai` step (needs `aiRuns` too). */
  aiAutomations: z.boolean().default(false),
  /** Guests may start runs too (the assistant plugin must let them in as well). */
  aiRunGuests: z.boolean().default(false),
  /** Runs may search the web and read the pages found (through the search service set in the assistant plugin). Never for guests. */
  aiWeb: z.boolean().default(false),
  /** Domains runs may read on the web (a domain also allows its subdomains). Empty: any public site, except the denied ones. */
  aiWebAllow: z.array(aiWebEntry).max(AI_WEB_ENTRIES_MAX).default([]),
  /** Domains runs never read on the web, whatever else allows them. */
  aiWebDeny: z.array(aiWebEntry).max(AI_WEB_ENTRIES_MAX).default([]),
  /** Runs a person may start from the chat in 24 hours (besides AI_RUN_LIMITS.perHour an hour). */
  aiRunsPerDay: z.number().int().min(1).max(1000).default(10),
  /** Runs the automations of one person may start in 24 hours. */
  aiAutomationsPerDay: z.number().int().min(1).max(1000).default(10),
  /** Model calls one run may make at most. */
  aiRunCalls: z.number().int().min(3).max(40).default(12),
  /** Minutes one run may work (its waits don't count), times its effort's factor (AI_EFFORT_FACTORS), at most AI_RUN_LIMITS.maxMinutes. */
  aiRunMinutes: z.number().int().min(1).max(60).default(20),
  /** Runs at work at the same time on the server; the others wait their turn. */
  aiRunsParallel: z.number().int().min(1).max(3).default(1),
  /** Model calls one run makes at the same time (one at a time with Ollama, whatever this says). */
  aiCallsParallel: z.number().int().min(1).max(4).default(2),
  /** Days the long texts of finished runs (what they were given to read, what their steps read and noted) are kept; their answers stay. */
  aiRunKeepDays: z.number().int().min(1).max(365).default(7),
});
export type InstanceSettings = z.infer<typeof instanceSettingsInput>;

export const DEFAULT_INSTANCE_SETTINGS: InstanceSettings = instanceSettingsInput.parse({});
