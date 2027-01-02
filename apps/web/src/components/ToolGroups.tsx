import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { listText, t, TOOL_GROUPS, type ApiToken, type ToolGroup, type UpdateApiTokenInput } from "@whispmind/shared";
import { api } from "../lib/api";
import { CheckSetting, LineWithHelp } from "./HelpSign";
import { ErrorText } from "./ui";

/** What a new connection that may write begins with: what is asked of an agent every day. */
export const FIRST_TOOLS: ToolGroup[] = ["pages"];

/** The groups of tools that an agent is offered, to tick. */
export function ToolGroupChoice({ value, onChange }: { value: readonly ToolGroup[]; onChange: (groups: ToolGroup[]) => void }) {
  return (
    <fieldset data-tool-groups>
      <legend className="mb-1 text-sm font-medium">{t("tokens.tools")}</legend>
      <p className="mb-1 text-xs text-neutral-500">
        <LineWithHelp about={t("tokens.tools")} text={t("tokens.toolsLine")} more={t("tokens.toolsHelp")} />
      </p>
      {TOOL_GROUPS.map((group) => (
        <label key={group} className="flex items-start gap-2 py-0.5 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600"
            checked={value.includes(group)}
            onChange={(e) => onChange(TOOL_GROUPS.filter((one) => (one === group ? e.target.checked : value.includes(one))))}
            data-tool-group={group}
          />
          <span>
            {t(`tokens.tools.${group}`)} <span className="block text-xs text-neutral-500">{t(`tokens.tools.${group}Help`)}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** The groups of a connection there is, in a line, and the way to change them, and whether the person is asked before what can't be undone. */
export function TokenTools({ token }: { token: ApiToken }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // What was ticked shows at once, and the next tick counts from it: the answer may take its time. One is sent after the other.
  const [ticked, setTicked] = useState<UpdateApiTokenInput>({});
  const sending = useRef<Promise<void>>(Promise.resolve());
  const { toolGroups, unattended } = { ...token, ...ticked };
  const groups = toolGroups ?? TOOL_GROUPS;

  function change(body: UpdateApiTokenInput) {
    if (body.toolGroups && !body.toolGroups.length) return setError(new Error(t("tokens.pickTools")));
    setTicked((before) => ({ ...before, ...body }));
    const sent: Promise<void> = sending.current.then(async () => {
      setError(null);
      try {
        await api(`/tokens/${token.id}`, { method: "PATCH", body });
      } catch (err) {
        setError(err);
      }
      await qc.invalidateQueries({ queryKey: ["api-tokens"] });
      if (sending.current === sent) setTicked({});
    });
    sending.current = sent;
  }

  return (
    <div className="text-xs text-neutral-500" data-token-tools>
      {toolGroups ? t("common.labelled", { label: t("tokens.tools"), value: listText(groups.map((group) => t(`tokens.tools.${group}`))) }) : t("tokens.tools.all")}
      {unattended && ` · ${t("tokens.unattended")}`}{" "}
      <button type="button" className="text-blue-600 hover:underline dark:text-blue-400" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? t("common.close") : t("tokens.tools.change")}
      </button>
      {open && (
        <div className="mt-2 space-y-2 rounded-md border border-neutral-200 p-3 text-neutral-900 dark:border-neutral-800 dark:text-neutral-100">
          <ToolGroupChoice value={groups} onChange={(toolGroups) => change({ toolGroups })} />
          <p className="text-xs text-neutral-500">{t("tokens.tools.changed")}</p>
          <CheckSetting
            small
            plain
            className="border-t border-neutral-200 pt-2 dark:border-neutral-800"
            label={t("tokens.unattended")}
            help={t("tokens.unattendedLine")}
            more={t("tokens.unattendedHelp")}
            checked={unattended}
            onChange={(e) => change({ unattended: e.target.checked })}
            data-token-unattended
          />
          <ErrorText error={error} />
        </div>
      )}
    </div>
  );
}
