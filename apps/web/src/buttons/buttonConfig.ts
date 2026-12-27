import {
  BUTTON_FORM_FIELDS_MAX,
  BUTTON_FORM_TITLE_MAX,
  BUTTON_LABEL_MAX,
  BUTTON_STEPS_MAX,
  buttonConfigSchema,
  buttonStepSchema,
  emptyButtonConfig,
  formFieldSchema,
  usesAi,
  type ButtonConfig,
} from "@whispmind/shared";

/**
 * How well this version of the app can read the settings of a button:
 * - `fine`: all of them;
 * - `unreadable`: something in them is of a kind it doesn't know, or was never finished. The button can't be run;
 * - `more`: the button works, but there are settings that saving it here would drop.
 *
 * An open tab and an installed app can be older than whoever set the button up. Saving writes all of its settings anew, for everybody.
 */
export type ButtonReading = "fine" | "unreadable" | "more";

/**
 * The settings of a button as they are stored, in a page or in a column. Of unreadable ones, `config` holds the parts that can be read: what
 * the button is called, and what is left to go on with for a person who edits it anyway.
 */
export function readButtonConfig(value: unknown): { config: ButtonConfig; reading: ButtonReading } {
  const { data } = buttonConfigSchema.safeParse(value ?? {});
  if (data) return { config: data, reading: leavesOut(data, value) ? "more" : "fine" };
  return { config: readableParts(value), reading: "unreadable" };
}

/** Whether a setting is missing in what was read. What was filled in, or trimmed, isn't. */
function leavesOut(read: unknown, stored: unknown): boolean {
  if (!stored || typeof stored !== "object") return false;
  if (!read || typeof read !== "object") return true;
  return Object.entries(stored).some(([key, value]) => value !== undefined && (!Object.hasOwn(read, key) || leavesOut((read as Record<string, unknown>)[key], value)));
}

interface Reader<T> {
  safeParse: (value: unknown) => { data?: T };
}
const each = <T>(reader: Reader<T>, value: unknown): T[] => (Array.isArray(value) ? value.map((v) => reader.safeParse(v).data).filter((v) => v !== undefined) : []);

function readableParts(value: unknown): ButtonConfig {
  const stored = Object(value) as Record<string, unknown>;
  const { shape } = buttonConfigSchema;
  const label = typeof stored.label === "string" ? stored.label.slice(0, BUTTON_LABEL_MAX) : "";
  const layout = shape.layout.safeParse(stored.layout).data;
  // Where it stands is kept in any case, so that the buttons around it stay in their places.
  const bare: ButtonConfig = { ...emptyButtonConfig(), label, ...(layout ? { layout } : {}) };
  const { title, fields } = Object(stored.form) as Record<string, unknown>;
  // A newer version may allow more of them: the first ones, as many as this one takes, are better than none.
  const asked = each(formFieldSchema, fields).slice(0, BUTTON_FORM_FIELDS_MAX);
  const steps = each(buttonStepSchema, stored.steps).filter((step) => !usesAi([step]));
  const parts = {
    ...bare,
    color: shape.color.safeParse(stored.color).data ?? bare.color,
    steps: steps.slice(0, BUTTON_STEPS_MAX),
    form: asked.length ? { title: typeof title === "string" ? title.slice(0, BUTTON_FORM_TITLE_MAX) : "", fields: asked } : null,
  };
  return buttonConfigSchema.safeParse(parts).data ?? bare;
}
