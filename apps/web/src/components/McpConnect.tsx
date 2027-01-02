import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { t, type MessageKey } from "@whispmind/shared";
import { copyText } from "../lib/browser";
import { LineWithHelp } from "./HelpSign";
import { Button, Select } from "./ui";

const DOCS_URL = "https://github.com/mxmahmoud/whispmind/blob/main/docs/MCP.md";

interface Agent {
  name: string;
  /** What to do, and what to type or paste for it. The menus are named as their makers name them: docs/MCP.md has their pages, and when they were read. */
  steps: MessageKey;
  /** The same as a path of menus, where that is enough: `steps` waits behind the help sign then. */
  path?: MessageKey;
  snippet?: (url: string) => string;
  /** Its maker's servers ask, not the person's computer. */
  cloud?: true;
  /** The part of the guide about it. */
  part: string;
}

const servers = (server: object) => JSON.stringify({ mcpServers: { whispmind: server } }, null, 2);
/** Where a token belongs. */
const BEARER = "Authorization: Bearer nt_…";

const AGENTS = {
  claude: { name: "Claude", steps: "mcp.steps.claude", path: "mcp.steps.claudeLine", cloud: true, part: "connecting-claude" },
  chatgpt: { name: "ChatGPT", steps: "mcp.steps.chatgpt", path: "mcp.steps.chatgptLine", cloud: true, part: "connecting-chatgpt" },
  gemini: { name: "Gemini", steps: "mcp.steps.gemini", path: "mcp.steps.geminiLine", cloud: true, part: "connecting-gemini" },
  claudeCode: { name: "Claude Code", steps: "mcp.steps.token", snippet: (url) => `claude mcp add --transport http whispmind ${url} --header "${BEARER}"`, part: "claude-code" },
  codex: { name: "Codex", steps: "mcp.steps.signIn", snippet: (url) => `codex mcp add whispmind --url ${url}`, part: "codex" },
  geminiCli: { name: "Gemini CLI", steps: "mcp.steps.token", snippet: (url) => `gemini mcp add --transport http --scope user --header "${BEARER}" whispmind ${url}`, part: "gemini-cli" },
  vscode: { name: "VS Code", steps: "mcp.steps.vscode", path: "mcp.steps.vscodeLine", part: "vs-code" },
  cursor: { name: "Cursor", steps: "mcp.steps.cursor", snippet: (url) => servers({ url, headers: { Authorization: "Bearer nt_…" } }), part: "cursor" },
  other: { name: "", steps: "mcp.steps.other", snippet: () => BEARER, part: "any-other-agent" },
} as const satisfies Record<string, Agent>;
type AgentId = keyof typeof AGENTS;

function CopyButton({ text, about }: { text: string; about: string }) {
  const [copied, setCopied] = useState(false);
  return (
    // Without clipboard access (http), the text stays selectable.
    <Button type="button" variant="ghost" aria-label={`${copied ? t("tokens.copied") : t("tokens.copy")}: ${about}`} onClick={() => void copyText(text).then(setCopied, () => {})}>
      {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? t("tokens.copied") : t("tokens.copy")}
    </Button>
  );
}

/** How to connect an AI agent to Whispmind's MCP server: its address, and the steps for the one that is chosen. */
export function McpConnect() {
  const url = `${window.location.origin}/mcp`;
  const [chosen, setChosen] = useState<AgentId>("claude");
  const agent: Agent = AGENTS[chosen];
  const snippet = agent.snippet?.(url);
  const secure = window.location.protocol === "https:";
  return (
    <div className="space-y-3 text-sm" data-mcp>
      <p className="text-neutral-600 dark:text-neutral-400">{t("mcp.line")}</p>
      <div>
        <span className="mb-1 block font-medium">{t("mcp.address")}</span>
        <div className="flex items-center gap-2">
          <input
            readOnly
            value={url}
            aria-label={t("mcp.address")}
            onFocus={(e) => e.target.select()}
            dir="ltr"
            className="min-w-0 flex-1 rounded border border-neutral-300 bg-white px-2 py-1 font-mono text-xs dark:border-neutral-700 dark:bg-neutral-900"
            data-mcp-url
          />
          <CopyButton text={url} about={t("mcp.address")} />
        </div>
      </div>
      <label className="block">
        <span className="mb-1 block font-medium">{t("mcp.agent")}</span>
        <Select value={chosen} onChange={(e) => setChosen(e.target.value as AgentId)} data-mcp-agent>
          {Object.entries(AGENTS).map(([id, { name }]) => (
            <option key={id} value={id}>
              {name || t("mcp.agentOther")}
            </option>
          ))}
        </Select>
      </label>
      <div className="space-y-2" data-mcp-steps={chosen}>
        <p>{agent.path ? <LineWithHelp about={agent.name} text={t(agent.path)} more={t(agent.steps)} /> : t(agent.steps)}</p>
        {snippet && (
          <div className="flex items-start gap-2">
            <pre dir="ltr" className="min-w-0 flex-1 rounded bg-neutral-100 px-2 py-1.5 text-start font-mono text-xs break-all whitespace-pre-wrap dark:bg-neutral-800">
              {snippet}
            </pre>
            <CopyButton text={snippet} about={agent.name || t("mcp.agentOther")} />
          </div>
        )}
        {agent.cloud && (
          <p className={secure ? "text-xs text-neutral-500" : "text-xs text-amber-700 dark:text-amber-400"} data-mcp-reach>
            {secure ? (
              t("mcp.public", { name: agent.name })
            ) : (
              <LineWithHelp about={t("mcp.address")} text={t("mcp.notHttpsLine", { name: agent.name })} more={t("mcp.notHttps", { name: agent.name })} />
            )}
          </p>
        )}
        <a href={`${DOCS_URL}#${agent.part}`} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline dark:text-blue-400">
          {t("mcp.docs")}
        </a>
      </div>
    </div>
  );
}
