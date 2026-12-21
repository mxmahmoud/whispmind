// "assistant" plugin: how much the model thinks before it answers, for each use (the menu of a selection, the chat,
// work in steps), written in the words of each service. Pure functions: server.js merges what they give into the
// request.
//
// The levels a service knows were checked against each one's documentation: Anthropic's effort and thinking per model,
// OpenAI's reasoning_effort (whose values depend on the model), DeepSeek's thinking and reasoning_effort, Ollama's think
// (on or off, or the levels of the models that have them).
// A level a service lacks becomes the nearest one below; a service or model not listed gets nothing, and a server
// that refuses these fields all the same is asked again without them (see server.js).

/** The levels an administrator chooses from: "default" sends nothing (the service decides), then from the least. */
export const LEVELS = ["default", "off", "low", "medium", "high", "max"];
/** What a person may choose for a conversation: the administrator's level ("default"), or one of these. */
export const PRESETS = { default: null, fast: "low", thorough: "high", max: "max" };
/** The uses, each with its own setting. */
export const USES = { quick: "effortQuick", chat: "effortChat", run: "effortRuns" };
/** How a server of the OpenAI kind is told the effort (setting effortStyle). */
export const STYLES = ["auto", "openai", "deepseek", "none"];
/** The most a person may choose, when the administrator didn't say. */
export const DEFAULT_MOST = "high";

const RANK = { off: 0, low: 1, medium: 2, high: 3, max: 4 };

/** Claude models that take an effort. Claude Opus 4.5 stops at high; the others go up to max. */
export const EFFORT_MODELS = /^claude-(?:(?:opus|sonnet|haiku|fable|mythos)-5|mythos-preview|opus-4-[5-8]|sonnet-4-6)/;
/** Claude models that stop at high. */
const HIGH_AT_MOST = /^claude-opus-4-5/;
/** Claude models that only think when asked to: adaptive thinking is asked for from a medium effort on. */
const THINK_WHEN_ASKED = /^claude-(?:opus-4-[6-8]|sonnet-4-6)/;
/** Claude models that write up to 128,000 tokens for one answer (the others 64,000). */
export const LONG_OUTPUT_MODELS = /^claude-(?:(?:opus|sonnet|haiku|fable|mythos)-5|mythos-preview|opus-4-[6-8]|sonnet-4-6)/;

/**
 * OpenAI's own reasoning models and the values of reasoning_effort they take, least first. Other models (gpt-4o,
 * the chat and search variants, o1-mini…) get nothing.
 */
const OPENAI_FAMILIES = [
  { test: /^(?:o1|o3|o3-mini|o4-mini)(?:-\d{4}-\d{2}-\d{2})?$/, values: ["low", "medium", "high"] },
  { test: /^gpt-5(?:-mini|-nano)?(?:-\d{4}-\d{2}-\d{2})?$/, values: ["minimal", "low", "medium", "high"] },
  { test: /^gpt-5\.1(?:-mini|-nano)?(?:-\d{4}-\d{2}-\d{2})?$/, values: ["none", "low", "medium", "high"] },
  { test: /^gpt-5\.[2-9](?:-mini|-nano)?(?:-\d{4}-\d{2}-\d{2})?$/, values: ["none", "low", "medium", "high", "xhigh"] },
  // The GPT-6 models refuse "none" (some "minimal" too), and on Chat Completions "max".
  { test: /^gpt-6(?:\.\d+)?(?:-[a-z]+)?(?:-\d{4}-\d{2}-\d{2})?$/, values: ["low", "medium", "high", "xhigh"] },
];
const NOT_REASONING = /-(?:chat|search|audio|realtime|transcribe|tts|codex|pro)(?:-|$)/;

/**
 * Ollama models whose think takes a level ("low", "medium", "high") rather than on or off: GPT-OSS, whose thinking
 * can't be turned off (gpt-oss:20b, gpt-oss-safeguard:120b, a copy under a namespace…).
 */
const OLLAMA_LEVELS = /(?:^|\/)gpt-oss(?:[-:]|$)/i;

const openAiFamily = (model) => (NOT_REASONING.test(model) ? null : (OPENAI_FAMILIES.find((f) => f.test.test(model)) ?? null));

const hostOf = (address) => {
  try {
    return new URL(address).hostname.toLowerCase();
  } catch {
    return "";
  }
};

/** The administrator's choices, each checked: the level of each use, the most a person may choose, the style. */
export function effortSettings(s = {}) {
  const level = (v) => (LEVELS.includes(v) ? v : "default");
  return {
    quick: level(s.effortQuick),
    chat: level(s.effortChat),
    run: level(s.effortRuns),
    most: Object.hasOwn(RANK, s.effortMax) && s.effortMax !== "off" ? s.effortMax : DEFAULT_MOST,
    style: STYLES.includes(s.effortStyle) ? s.effortStyle : "auto",
  };
}

/**
 * How the effort is written for this service and model: "anthropic", "openai" (OpenAI's own reasoning models),
 * "deepseek", "compatible" (reasoning_effort of a compatible server), "ollama", or null (nothing is sent: Mistral,
 * a Claude model without effort, a model or server not known).
 */
export function dialectOf({ provider, custom = "", model = "", style = "auto" }) {
  if (provider === "anthropic") return EFFORT_MODELS.test(model) ? "anthropic" : null;
  if (provider === "ollama") return "ollama";
  if (provider !== "openai" || style === "none") return null;
  if (style === "deepseek") return "deepseek";
  if (!custom && openAiFamily(model)) return "openai";
  if (style === "openai") return "compatible";
  if (custom && hostOf(custom) === "api.deepseek.com") return "deepseek";
  return null;
}

/**
 * The level that is really used: "default" when nothing is sent, else the level asked for or, when the service lacks
 * it, the nearest one below (the least there is for "off" where thinking can't be turned off).
 */
export function effectiveLevel(dialect, model, level) {
  if (!dialect || !Object.hasOwn(RANK, level)) return "default";
  switch (dialect) {
    case "anthropic":
      // "off" is the lowest effort: thinking is never turned off in so many words, which some models refuse (others
      // only at the highest efforts). Opus 4.6 to 4.8 and Sonnet 4.6 don't think at it anyway (see effortFields).
      if (level === "off") return "low";
      return level === "max" && HIGH_AT_MOST.test(model) ? "high" : level;
    case "openai": {
      const { values } = openAiFamily(model);
      if (level === "off") return values[0] === "low" ? "low" : "off";
      if (level === "max") return values[values.length - 1] === "high" ? "high" : "max";
      return level;
    }
    // DeepSeek has no medium: it takes it as high.
    case "deepseek":
      return level === "medium" ? "high" : level;
    case "compatible":
      return level === "off" ? "low" : level === "max" ? "high" : level;
    case "ollama":
      return OLLAMA_LEVELS.test(model) ? (level === "off" ? "low" : level === "max" ? "high" : level) : level;
    default:
      return level;
  }
}

/** The fields merged into the request for this level (none for "default"). */
export function effortFields(dialect, model, level) {
  const at = effectiveLevel(dialect, model, level);
  if (at === "default") return {};
  switch (dialect) {
    case "anthropic": {
      const fields = { output_config: { effort: at } };
      // What the model thinks is never shown: it isn't sent either.
      if (THINK_WHEN_ASKED.test(model) && RANK[at] >= RANK.medium) fields.thinking = { type: "adaptive", display: "omitted" };
      return fields;
    }
    case "openai": {
      const { values } = openAiFamily(model);
      return { reasoning_effort: at === "off" ? values[0] : at === "max" ? values[values.length - 1] : at };
    }
    case "deepseek":
      return at === "off"
        ? { thinking: { type: "disabled" } }
        : { thinking: { type: "enabled" }, reasoning_effort: at === "low" ? "low" : at === "max" ? "max" : "high" };
    case "compatible":
      return { reasoning_effort: at };
    case "ollama":
      return { think: OLLAMA_LEVELS.test(model) ? at : RANK[at] >= RANK.medium };
    default:
      return {};
  }
}

/** A level lowered to the most a person may choose. */
const lowered = (level, most) => (RANK[level] > RANK[most] ? most : level);

/**
 * The level of a request: the administrator's for the use, or the person's choice (a preset: fast, thorough, max)
 * lowered to the most allowed. Guests always get the administrator's.
 */
export function chosenLevel(config, use, preset, { guest = false } = {}) {
  const own = config[use] ?? "default";
  if (guest || typeof preset !== "string" || !Object.hasOwn(PRESETS, preset) || !PRESETS[preset]) return own;
  return lowered(PRESETS[preset], config.most);
}

/**
 * What a person may choose: "default" (the administrator's level), then the presets that change what is sent, each
 * once. `refused(fields)` tells fields the service refused (they would send nothing). One choice: no menu to show.
 */
export function choices(dialect, model, most, refused = () => false) {
  const out = ["default"];
  if (!dialect) return out;
  const seen = new Set(["{}"]);
  for (const preset of ["fast", "thorough", "max"]) {
    const fields = effortFields(dialect, model, lowered(PRESETS[preset], most));
    const key = JSON.stringify(fields);
    if (seen.has(key) || refused(fields)) continue;
    seen.add(key);
    out.push(preset);
  }
  return out;
}

/** How much longer an answer may take at each level than the administrator's longest time. */
export const TIME_FACTORS = { default: 1, off: 1, low: 1, medium: 1.5, high: 2, max: 4 };
/** The longest an answer may take at any level (ms). */
export const LONGEST_MS = 3_600_000;
/** The longest silence of the service (ms), by level: a model that thinks long may send nothing for minutes. */
export const IDLE_MS = { default: 120_000, off: 120_000, low: 120_000, medium: 120_000, high: 300_000, max: 600_000 };

/** The time an answer may take (ms) and the longest silence of the service, for a level really used. */
export function timeLimits(ms, level) {
  const at = Object.hasOwn(TIME_FACTORS, level) ? level : "default";
  return { ms: Math.min(LONGEST_MS, Math.round(ms * TIME_FACTORS[at])), idleMs: IDLE_MS[at] };
}

/** A refusal (HTTP 400) that names a field of the effort: the request is sent again without them. */
export const NAMES_EFFORT = /reasoning_effort|reasoning\.effort|output_config|thinking|\bthink\b/i;
/** A refusal (HTTP 400) that names the most the model may write. */
export const NAMES_MAX_TOKENS = /max_tokens/i;
