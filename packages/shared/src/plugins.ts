import { z } from "zod";
import { localized, t, type LocalizedText } from "./i18n/index.js";

/** Plugin and block ids: lowercase letters, digits and "_" (they end up in node names and URLs). */
const pluginId = z.string().regex(/^[a-z][a-z0-9_]{1,39}$/, { error: () => t("validation.pluginId") });

/** A text of the manifest, either a plain string or one per language: { "en": "Embed", "fr": "Intégration" }. */
const localizedText = (max: number) => z.union([z.string().max(max), z.record(z.string().regex(/^[a-z]{2}$/), z.string().max(max))]);

export const PLUGIN_SETTING_TYPES = ["text", "password", "number", "boolean", "select"] as const;

const settingKey = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/);

export const pluginSettingSchema = z.object({
  /** A heading the form shows above this setting, for it and those after it, up to the next one that has a heading. */
  section: localizedText(60).optional(),
  /** With a `section`: one line under its heading, for what holds for all of it (where its data goes, what it costs). */
  sectionLine: localizedText(100).optional(),
  key: settingKey,
  label: localizedText(100),
  type: z.enum(PLUGIN_SETTING_TYPES),
  /** With a `notice`, and in the built-in plugins, the form shows a long one's first sentence, and the rest behind a help sign. */
  help: localizedText(500).optional(),
  /** What the form always shows, after the first sentence of `help` (empty: nothing to point out): what goes to another service, what it costs, who can see it, what can't be undone. */
  notice: localizedText(300).optional(),
  /** All the form shows under the setting (empty: nothing); `help` and `notice` then wait whole behind the sign. */
  line: localizedText(100).optional(),
  /** text, number: an example or the default, shown in the empty field. */
  placeholder: localizedText(100).optional(),
  /** Rarely needed: it waits under "More", at the end of its section. */
  rare: z.boolean().optional(),
  default: z.union([z.string(), z.number(), z.boolean()]).optional(),
  /** number: the smallest and the largest value it takes, both included. The form and the server refuse the others. */
  min: z.number().optional(),
  max: z.number().optional(),
  /** select: the choices. */
  options: z.array(z.object({ value: z.string(), label: localizedText(100) })).optional(),
  /**
   * password: the other settings this secret goes with (the address it is sent to, the service, the client it belongs
   * to). A save that changes one of them drops the saved secret, unless the same save brings a new one.
   */
  tiedTo: z.array(settingKey).min(1).max(10).optional(),
});
type PluginSettingManifest = z.infer<typeof pluginSettingSchema>;

/** Whether a number setting takes this value (see `min` and `max`). */
export const inRange = (s: Pick<PluginSettingManifest, "min" | "max">, value: number) => value >= (s.min ?? -Infinity) && value <= (s.max ?? Infinity);

/** A setting, with its texts in the reader's language. */
export interface PluginSetting extends Omit<PluginSettingManifest, "section" | "sectionLine" | "label" | "help" | "notice" | "line" | "placeholder" | "options"> {
  section?: string;
  sectionLine?: string;
  label: string;
  help?: string;
  notice?: string;
  line?: string;
  placeholder?: string;
  options?: { value: string; label: string }[];
}

export const pluginBlockSchema = z.object({
  id: pluginId,
  title: localizedText(60),
  description: localizedText(200).default(""),
  /** An emoji shown in the "/" menu. */
  icon: z.string().max(8).default("🧩"),
  /** Extra words that find the block in the "/" menu. */
  keywords: localizedText(200).default(""),
  /** Data of a new block. */
  defaultData: z.record(z.string(), z.unknown()).default({}),
});
type PluginBlockManifest = z.infer<typeof pluginBlockSchema>;

/** A block, with its texts in the reader's language (keywords in every language). */
export interface PluginBlock extends Omit<PluginBlockManifest, "title" | "description" | "keywords"> {
  title: string;
  description: string;
  keywords: string;
}

export const pluginPropertyTypeSchema = z.object({
  id: pluginId,
  /** Shown in the list of column types. */
  name: localizedText(60),
  description: localizedText(200).default(""),
  /** An emoji. */
  icon: z.string().max(8).default("🧩"),
});
type PluginPropertyTypeManifest = z.infer<typeof pluginPropertyTypeSchema>;

/** A column type, with its texts in the reader's language. */
export interface PluginPropertyType extends Omit<PluginPropertyTypeManifest, "name" | "description"> {
  name: string;
  description: string;
}

/** Content of a plugin's manifest.json. */
export const pluginManifestSchema = z
  .object({
    id: pluginId,
    name: localizedText(100),
    version: z.string().min(1).max(40),
    description: localizedText(1000).default(""),
    /** What it does, in a few words: with it, the list of plugins shows this, and the description waits behind a help sign. */
    summary: localizedText(100).optional(),
    author: z.string().max(200).optional(),
    homepage: z.string().url().optional(),
    /** Server code (ES module), relative to the plugin folder. */
    server: z.string().optional(),
    /** Browser code (ES module), relative to the plugin folder. */
    client: z.string().optional(),
    blocks: z.array(pluginBlockSchema).max(50).default([]),
    /** Column types for databases: the cells keep a text, the plugin's browser code shows and edits it. */
    propertyTypes: z.array(pluginPropertyTypeSchema).max(20).default([]),
    settings: z.array(pluginSettingSchema).max(50).default([]),
    /** Built-in plugins only: enabled until the admin turns it off. */
    enabledByDefault: z.boolean().default(false),
    /**
     * Whether guests (people invited from outside on a page) may call the plugin's own routes; the plugin's checks
     * still apply. Without it, the server refuses them every route that isn't public.
     */
    guests: z.boolean().default(false),
  })
  .superRefine((manifest, ctx) => {
    manifest.settings.forEach((s, i) => {
      if (s.min !== undefined || s.max !== undefined) {
        if (s.type !== "number") ctx.addIssue({ code: "custom", path: ["settings", i], message: "only a number can have a min or a max" });
        else if (s.min !== undefined && s.max !== undefined && s.min > s.max) ctx.addIssue({ code: "custom", path: ["settings", i, "min"], message: "min is larger than max" });
        else if (typeof s.default === "number" && !inRange(s, s.default)) ctx.addIssue({ code: "custom", path: ["settings", i, "default"], message: "the default is not between min and max" });
      }
      if (!s.tiedTo) return;
      if (s.type !== "password") ctx.addIssue({ code: "custom", path: ["settings", i, "tiedTo"], message: "only a password can be tied to other settings" });
      s.tiedTo.forEach((key, j) => {
        const other = manifest.settings.find((o) => o.key === key);
        if (!other || other === s || other.type === "password") {
          ctx.addIssue({ code: "custom", path: ["settings", i, "tiedTo", j], message: `"${key}" is not another setting of this plugin (nor a password)` });
        }
      });
    });
  });
export type PluginManifest = z.infer<typeof pluginManifestSchema>;

/** A formula function added by a plugin (computed on the server). */
export interface PluginFormulaFunction {
  name: string;
  min: number;
  max: number;
  help: string;
}

/** What every page needs to know about plugins: blocks (for the editor schema) and browser code. */
export interface ClientPluginInfo {
  id: string;
  name: string;
  version: string;
  enabled: boolean;
  /** URL of the browser code, when enabled. */
  clientUrl: string | null;
  blocks: PluginBlock[];
  propertyTypes: PluginPropertyType[];
  formulaFunctions: PluginFormulaFunction[];
}

/** A user's account on another service, kept by a plugin. */
export interface ConnectedAccount {
  pluginId: string;
  /** The plugin's name. */
  name: string;
  /** What identifies the account ("ada@gmail.com"), or null when the user hasn't connected one. */
  account: string | null;
}

/** A plugin as the admin sees it. */
export interface AdminPluginInfo {
  id: string;
  name: string;
  version: string;
  description: string;
  /** The description in a few words, when the plugin gives one. */
  summary: string | null;
  author: string | null;
  homepage: string | null;
  builtin: boolean;
  enabled: boolean;
  /** Load or start error, if any. */
  error: string | null;
  settings: PluginSetting[];
  /** Current values; passwords are never sent back, only whether one is set. */
  values: Record<string, string | number | boolean | { set: boolean }>;
}

export const updatePluginInput = z.object({
  enabled: z.boolean().optional(),
  /** Values by setting key. A password left out keeps its current value; null clears it. */
  values: z.record(z.string(), z.union([z.string().max(5000), z.number(), z.boolean(), z.null()])).optional(),
});

/** A setting's value as plugins get it, to compare two saves: its default when unset, a text without its outer spaces. */
function comparableValue(s: Pick<PluginSettingManifest, "type" | "default">, v: unknown): unknown {
  const value = v ?? s.default ?? (s.type === "boolean" ? false : "");
  return typeof value === "string" ? value.trim() : value;
}

/**
 * The settings a secret is tied to (`tiedTo`) that a save changes, from the values `before` to those `after` (by key;
 * unset ones take their default). A saved secret is only sent where it was typed for: it is dropped when this isn't
 * empty, unless the same save brings a new one.
 */
export function changedTies(
  settings: readonly Pick<PluginSettingManifest, "key" | "type" | "default">[],
  secret: Pick<PluginSettingManifest, "tiedTo">,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): string[] {
  return (secret.tiedTo ?? []).filter((key) => {
    const s = settings.find((x) => x.key === key);
    return !!s && comparableValue(s, before[key]) !== comparableValue(s, after[key]);
  });
}

/** A manifest's setting, in the current language. */
export function localizeSetting(s: PluginSettingManifest): PluginSetting {
  const text = (one: LocalizedText | undefined) => (one === undefined ? undefined : localized(one));
  return {
    ...s,
    section: text(s.section),
    sectionLine: text(s.sectionLine),
    label: localized(s.label),
    help: text(s.help),
    notice: text(s.notice),
    line: text(s.line),
    placeholder: text(s.placeholder),
    options: s.options?.map((o) => ({ value: o.value, label: localized(o.label) })),
  };
}

/** A manifest's block, in the current language. */
export function localizeBlock(b: PluginBlockManifest): PluginBlock {
  const all = (text: LocalizedText) => (typeof text === "string" ? text : Object.values(text).join(" "));
  return { ...b, title: localized(b.title), description: localized(b.description), keywords: all(b.keywords) };
}

/** A manifest's column type, in the current language. */
export function localizePropertyType(p: PluginPropertyTypeManifest): PluginPropertyType {
  return { ...p, name: localized(p.name), description: localized(p.description) };
}

/** Name of the editor node of a plugin block. */
export const pluginNodeName = (pluginId: string, blockId: string) => `plugin_${pluginId}__${blockId}`;
