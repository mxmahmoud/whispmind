import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Bell, Check } from "lucide-react";
import { t, type CaptureInput, type PageSummary } from "@whispmind/shared";
import { api } from "../lib/api";
import { forInputMethod } from "../lib/focus";
import { useBackCloses } from "../lib/leaving";
import { useRefreshPages } from "../lib/queries";
import { fromInputValue, reminderBody, remindersKey, whenError } from "../lib/reminders";
import { controlKey } from "../lib/keys";
import { WhenPicker } from "./ReminderDialog";
import { Button, CancelButton, Modal } from "./ui";

export const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);
export const captureShortcutLabel = () => (isMac() ? "⌘⌥N" : `${controlKey()} Alt N`);

/** Opens quick capture with Ctrl+Alt+N (Cmd+Option+N on a Mac). */
export function useCaptureShortcut(open: () => void) {
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.altKey && !e.shiftKey && e.code === "KeyN") {
        e.preventDefault();
        open();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
}

function useCapture() {
  const qc = useQueryClient();
  const refresh = useRefreshPages();
  return async (input: Partial<CaptureInput>) => {
    const { page } = await api<{ page: PageSummary }>("/inbox", { method: "POST", body: input });
    await Promise.all([refresh(), qc.invalidateQueries({ queryKey: ["page", page.parentId] })]);
    return page;
  };
}

/**
 * Enter in the note adds it, as the button does: the browser first checks the fields of the form, and says so of a date
 * filled in by half. Shift+Enter, and the Enter that ends a word typed with an input method, stay in the text.
 */
export function submitOnEnter(e: KeyboardEvent<HTMLTextAreaElement>) {
  if (e.key !== "Enter" || e.shiftKey || forInputMethod(e.nativeEvent)) return;
  e.preventDefault();
  e.currentTarget.form?.requestSubmit();
}

/** A box to drop a note in the inbox; it stays open for the next one. */
export function QuickCaptureDialog({ onClose }: { onClose: () => void }) {
  const capture = useCapture();
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<PageSummary | null>(null);
  // When to be reminded of the note (a field of type datetime-local); empty for no reminder.
  const [remind, setRemind] = useState("");
  const [reminded, setReminded] = useState(false);
  const qc = useQueryClient();
  const box = useRef<HTMLTextAreaElement>(null);
  // With something typed it stays over the page Back leads to, and nothing is lost.
  useBackCloses(onClose, !text.trim() && !remind && !saving);

  async function submit() {
    if (!text.trim() || saving) return;
    // What was said about the note before this one.
    setAdded(null);
    setError(null);
    const at = remind ? fromInputValue(remind) : null;
    const problem = remind ? whenError(at) : null;
    if (problem) return setError(problem);
    setSaving(true);
    let note: PageSummary | null = null;
    try {
      note = await capture({ text });
      setAdded(note);
      setReminded(false);
      setText("");
      setRemind("");
      box.current?.focus();
      // The reminder is about the note: it is named by the note's title, so it has no text of its own.
      if (at) {
        await api("/reminders", { method: "POST", body: reminderBody(at, "", note.id) });
        await qc.invalidateQueries({ queryKey: remindersKey });
        setReminded(true);
      }
    } catch (e) {
      // The note may be in the inbox even if the reminder was not made.
      setError(t(note ? "inbox.reminderFailed" : "inbox.failed", { error: e instanceof Error ? e.message : String(e) }));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={t("inbox.capture")} onClose={onClose}>
      <form
        data-quick-capture
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <textarea
          ref={box}
          autoFocus
          rows={4}
          value={text}
          aria-label={t("inbox.capture")}
          placeholder={t("inbox.placeholder")}
          className="w-full resize-none rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900"
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          onKeyDown={submitOnEnter}
        />
        <p className="mt-1 text-xs text-neutral-500">{t("inbox.hint")}</p>
        <div className="mt-3" data-capture-remind>
          <div className="mb-1 flex items-center gap-1.5 text-sm font-medium text-neutral-700 dark:text-neutral-300">
            <Bell size={14} /> {t("inbox.remind")}
          </div>
          <WhenPicker
            value={remind}
            onChange={(value) => {
              setRemind(value);
              setError(null);
            }}
            clearable
          />
        </div>
        {error && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
        {/* What was added is said whole: where it doesn't fit beside the buttons, it has the line above them. */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="min-w-0 text-sm text-neutral-500" aria-live="polite">
            {added && (
              <span key={added.id} className="nt-pop flex items-center gap-1.5" data-capture-added>
                <Check size={14} className="shrink-0 text-green-600" />
                <span className="min-w-0">{t(reminded ? "inbox.addedWithReminder" : "inbox.added")}</span>
                <Link to={`/page/${added.id}`} onClick={onClose} className="shrink-0 underline">
                  {t("inbox.open")}
                </Link>
              </span>
            )}
          </span>
          <span className="ms-auto flex shrink-0 gap-2">
            <CancelButton onClose={onClose} label={t("common.close")} />
            <Button type="submit" disabled={saving || !text.trim()}>
              {t("inbox.add")}
            </Button>
          </span>
        </div>
      </form>
    </Modal>
  );
}

/**
 * Where the installed app lands when something is shared to it from another app: the note goes in the inbox, and
 * the inbox opens.
 */
export function CapturePage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const capture = useCapture();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const input = { title: params.get("title") ?? undefined, text: params.get("text") ?? "", url: params.get("url") ?? undefined };
    // Some apps put the link in the text.
    if (!input.url && /^https?:\/\/\S+$/.test(input.text.trim())) Object.assign(input, { url: input.text.trim(), text: "" });
    capture(input)
      .then((page) => navigate(`/page/${page.parentId}`, { replace: true }))
      .catch((e) => setError(t("inbox.failed", { error: e instanceof Error ? e.message : String(e) })));
  }, [params, navigate, capture]);
  return <div className="mx-auto max-w-3xl px-5 py-16 text-sm text-neutral-500">{error ?? t("inbox.adding")}</div>;
}
