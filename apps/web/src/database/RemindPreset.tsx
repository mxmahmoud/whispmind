import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import {
  DATE_OFFSET_UNITS,
  DATE_TRIGGER_TIME,
  t,
  type Automation,
  type DatabaseData,
  type DatabaseProperty,
  type DateTrigger,
  type MessageKey,
} from "@whispmind/shared";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { askConfirm, showAlert } from "../lib/confirm";
import { Button, CancelButton, Modal, Select } from "../components/ui";
import { GROUND, HINT, LABEL, showInBody, TOUCH } from "../buttons/StepParts";
import { Switch } from "../routines/Switch";
import { ConditionsEditor } from "./AutomationConditions";
import { OFFSET_CHOICES, choiceOffset, clampOffset, conditionsFor, conditionsProblem, offsetChoice, offsetMax, takesOver, validTime } from "./automationForm";
import { automationsKey, peopleColumns, remindBody, remindForm, reminderOf, withWho, type RemindForm } from "./remindPreset";

/** One height for all, lists and texts, so that fields side by side stand on one line. On a phone they fill it. */
const field = "h-11 max-w-full max-md:grow md:h-9";
const input = `rounded-md border border-neutral-300 bg-white px-2 text-sm outline-none focus:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900 ${field}`;

/**
 * "Remind before…" on a date column. Makes one normal automation, "when the date arrives, tell these people", or
 * shows the one made before so it can be changed or removed. It is listed under Routines like any other.
 */
export function RemindPreset({ data, column, onClose }: { data: DatabaseData; column: DatabaseProperty; onClose: () => void }) {
  const { user } = useSession();
  const list = useQuery({
    queryKey: automationsKey(data.id),
    queryFn: async () => (await api<{ automations: Automation[] }>(`/databases/${data.id}/automations`)).automations,
  });
  const closeRef = useRef<(() => void) | null>(null);
  return (
    <Modal title={t("remind.title")} onClose={onClose} closeRef={closeRef}>
      {list.isSuccess ? (
        <ReminderForm data={data} column={column} existing={reminderOf(list.data, column, user?.id)} onClose={onClose} closeRef={closeRef} />
      ) : (
        <p className="text-sm text-neutral-500 dark:text-neutral-400">{list.isError ? (list.error instanceof Error ? list.error.message : String(list.error)) : t("common.loading")}</p>
      )}
    </Modal>
  );
}

function ReminderForm({
  data,
  column,
  existing,
  onClose,
  closeRef,
}: {
  data: DatabaseData;
  column: DatabaseProperty;
  existing: Automation | null;
  onClose: () => void;
  closeRef: React.MutableRefObject<(() => void) | null>;
}) {
  const qc = useQueryClient();
  const { user } = useSession();
  const [form, setForm] = useState<RemindForm>(() => remindForm(existing, data.properties));
  const [customOffset, setCustomOffset] = useState(() => offsetChoice(form.offset) === "custom");
  const [saving, setSaving] = useState(false);
  const people = peopleColumns(data.properties);
  const trigger: DateTrigger = { type: "date_reached", propertyId: column.id, ...(form.offset ? { offset: form.offset } : {}) };
  const set = (patch: Partial<RemindForm>) => setForm((f) => ({ ...f, ...patch }));

  // A phone's keyboard opens after the field has the focus and takes its room from the fields, which scroll nothing by
  // themselves: the field being filled in is brought back into sight, with its name.
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const screen = window.visualViewport ?? window;
    const keepInSight = () => {
      const at = document.activeElement;
      if (at && body.current?.contains(at)) showInBody(at.closest("label") ?? at, body.current);
    };
    screen.addEventListener("resize", keepInSight);
    return () => screen.removeEventListener("resize", keepInSight);
  }, []);

  const finish = async (work: () => Promise<unknown>) => {
    setSaving(true);
    try {
      await work();
      await qc.invalidateQueries({ queryKey: automationsKey(data.id) });
      closeRef.current?.();
    } catch (e) {
      void showAlert(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const save = async () => {
    const problem = conditionsProblem(conditionsFor(trigger, form.conditions), data);
    if (problem) return void showAlert(t(problem));
    // Saving makes the person saving the one it runs as, with their access.
    if (takesOver(existing, user) && !(await askConfirm(t("automation.confirmTakeOver", { name: existing!.createdByName })))) return;
    const body = remindBody(form, column, data, existing);
    await finish(() => api(existing ? `/automations/${existing.id}` : `/databases/${data.id}/automations`, { method: existing ? "PUT" : "POST", body }));
  };

  const remove = async () => {
    if (!existing || !(await askConfirm(t("remind.confirmRemove"), { danger: true }))) return;
    await finish(() => api(`/automations/${existing.id}`, { method: "DELETE" }));
  };

  return (
    // Never taller than what the dialog leaves of the window: the fields scroll, and Save stays in sight. The height is
    // what is left under the dialog's place (10vh), its padding, its title and the margin below it.
    <form
      className="-mx-3 flex max-h-[calc(100dvh-10vh-6.5rem)] flex-col"
      data-remind-form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {/* The side padding keeps the focus rings from being cut at the edge of what scrolls. */}
      <div ref={body} className={`min-h-0 space-y-4 overflow-y-auto overscroll-contain px-3 py-0.5 ${TOUCH} ${GROUND}`} data-remind-body>
        <p className={HINT}>{t("routine.remind.help", { column: column.name })}</p>

        <section className="space-y-2" data-remind-who>
          <div>
            <span className={LABEL}>{t("button.notifyTarget")}</span>
            <div className="flex flex-wrap gap-2">
              <Select
                className={field}
                value={form.who.kind}
                aria-label={t("button.notifyTarget")}
                onChange={(e) => setForm(withWho(form, e.target.value as "runner" | "people", data.properties))}
              >
                <option value="runner">{t("button.notifyRunner")}</option>
                {people.length > 0 && <option value="people">{t("button.notifyPeople")}</option>}
              </Select>
              {form.who.kind === "people" && (
                <Select
                  className={field}
                  value={form.who.propertyId}
                  aria-label={t("automation.column")}
                  onChange={(e) => form.who.kind === "people" && set({ who: { ...form.who, propertyId: e.target.value } })}
                >
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              )}
            </div>
          </div>
          {form.who.kind === "people" && (
            <label className="block">
              <span className={LABEL}>{t("button.notifyColumnEmpty")}</span>
              <Select
                className={`${field} max-md:w-full`}
                value={form.who.fallback}
                onChange={(e) => form.who.kind === "people" && set({ who: { ...form.who, fallback: e.target.value as "runner" | "none" } })}
              >
                <option value="none">{t("button.notifyFallbackNone")}</option>
                <option value="runner">{t("button.notifyFallbackRunner")}</option>
              </Select>
            </label>
          )}
        </section>

        <section role="group" aria-label={t("automation.trigger")} className="space-y-1" data-remind-when>
          <div className="flex flex-wrap items-end gap-x-3 gap-y-2 text-sm">
            <label className="flex max-w-full flex-col max-md:grow">
              <span className={LABEL}>{t("automation.offset")}</span>
              <Select
                className={field}
                value={customOffset ? "custom" : offsetChoice(form.offset)}
                onChange={(e) => {
                  const choice = e.target.value as (typeof OFFSET_CHOICES)[number];
                  setCustomOffset(choice === "custom");
                  set({ offset: choiceOffset(choice, form.offset) });
                }}
              >
                {OFFSET_CHOICES.map((choice) => (
                  <option key={choice} value={choice}>
                    {t(`automation.offset.${choice}` as MessageKey)}
                  </option>
                ))}
              </Select>
            </label>
            {customOffset && form.offset && (
              <span className="flex max-w-full items-center gap-2 max-md:grow" data-remind-offset>
                <input
                  type="number"
                  className={`${input} w-20`}
                  min={1}
                  max={offsetMax(form.offset.unit)}
                  value={form.offset.n}
                  aria-label={t("automation.offset")}
                  onChange={(e) => set({ offset: clampOffset(e.target.valueAsNumber, form.offset!.unit) })}
                />
                <Select
                  className={field}
                  value={form.offset.unit}
                  aria-label={t("automation.offset.unit")}
                  onChange={(e) => set({ offset: clampOffset(form.offset!.n, e.target.value as (typeof DATE_OFFSET_UNITS)[number]) })}
                >
                  {DATE_OFFSET_UNITS.map((unit) => (
                    <option key={unit} value={unit}>
                      {t(`automation.offsetUnit.${unit}` as MessageKey, { count: form.offset!.n })}
                    </option>
                  ))}
                </Select>
                <span className="text-neutral-500">{t("automation.offset.before")}</span>
              </span>
            )}
            <label className="flex flex-col max-md:grow">
              <span className={LABEL}>{t("automation.time")}</span>
              <input
                type="time"
                className={input}
                name="time"
                value={form.time ?? DATE_TRIGGER_TIME}
                onChange={(e) => set({ time: validTime(e.target.value) ? e.target.value : undefined })}
              />
            </label>
          </div>
          <p className={HINT}>{t("routine.remind.timeHelp")}</p>
        </section>

        <ConditionsEditor data={data} trigger={trigger} conditions={form.conditions} onChange={(conditions) => set({ conditions })} />

        {/* The switch is drawn a little inside its button: moved by that, it stands under the fields. */}
        <label className="-ml-1 flex w-fit cursor-pointer items-center gap-1 text-sm">
          <Switch checked={form.enabled} onChange={(enabled) => set({ enabled })} label={t("routine.remind.enabled")} />
          {t("routine.remind.enabled")}
        </label>
        {takesOver(existing, user) && <p className={HINT}>{`${t("automation.runsAs", { name: existing!.createdByName })} ${t("automation.runsAsChange")}`}</p>}
      </div>

      <div className="mx-2 mt-3 flex shrink-0 items-center gap-2 border-t border-neutral-200 px-1 pt-3 max-md:[&_button]:min-h-11 dark:border-neutral-800" data-remind-actions>
        {existing && (
          // On a phone a bin: in words it leaves no room beside it for the other two in most languages.
          <Button type="button" variant="danger" className="-ml-3 max-md:w-11" disabled={saving} onClick={() => void remove()} data-remind-remove>
            <Trash2 size={18} aria-hidden className="shrink-0 md:hidden" />
            <span className="max-md:sr-only">{t("remind.remove")}</span>
          </Button>
        )}
        <span className="ml-auto flex gap-2">
          <CancelButton onClose={onClose} />
          <Button type="submit" disabled={saving}>
            {t("common.save")}
          </Button>
        </span>
      </div>
    </form>
  );
}
