import { z } from "zod";
import { APP_NAME_MAX } from "./branding.js";
import { CUSTOM_FONTS_MAX, customFontSchema, fontIdSchema } from "./fonts.js";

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
   * Attached files that nothing has shown for 7 days (deleted blocks, emptied cells, images dropped before they were
   * placed) are deleted on their own (attachment-uses.ts). Off: files stay until someone deletes them.
   */
  deleteUnusedFiles: z.boolean().default(true),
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
});
export type InstanceSettings = z.infer<typeof instanceSettingsInput>;

export const DEFAULT_INSTANCE_SETTINGS: InstanceSettings = instanceSettingsInput.parse({});
