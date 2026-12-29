import { useEffect, useRef, useState } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { PageDetail } from "@whispmind/shared";
import { dbKey } from "../database/hooks";
import { ApiError } from "./api";
import { showAlert } from "./confirm";
import { keptFor } from "./offline";
import { isPageLeft, onPageLeft } from "./pageLeft";
import { keys } from "./queries";

/** How long the typing stops before a text is saved. */
const PAUSE = 400;

/**
 * Saves a text as it is typed: after each pause, one request at a time, so that an older text never arrives after a newer
 * one, and at last always the text as it was typed last.
 */
export class TextSaver {
  /** Typed and not sent yet. */
  private waiting: string | null = null;
  private typedBy: string | null | undefined;
  /** What waits goes as soon as nothing else is on its way: the pause is over, or the text is asked for at once. */
  private due = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private underWay = new Set<Promise<void>>();
  private sent = 0;
  private run: Promise<unknown> | null = null;
  private wake = () => {};

  /**
   * `failed` hears of a text that wasn't saved, but only when there is no newer one: that one decides then. `during` is
   * given the whole run, from a first request until nothing waits any more, so that others can tell that it goes on.
   */
  constructor(
    private send: (text: string) => Promise<unknown>,
    private failed: (error: unknown) => void,
    private during: (run: () => Promise<void>) => Promise<unknown> = (run) => run(),
  ) {}

  /** Whether the server may not have all that was typed: what it has stored is older than the text then. */
  get busy() {
    return this.waiting !== null || this.underWay.size > 0;
  }

  type(text: string) {
    this.waiting = text;
    this.typedBy = keptFor();
    this.due = false;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.go(), PAUSE);
  }

  /** Sends what waits without a further pause. Resolves when nothing waits or is on its way any more. */
  async flush(): Promise<void> {
    if (this.waiting !== null) this.go();
    await this.run;
  }

  private go() {
    clearTimeout(this.timer);
    this.due = true;
    // Nothing can wait for an answer any more once the page is being left.
    if (!this.underWay.size || isPageLeft()) this.sendNow();
    if (this.busy) this.run ??= this.during(() => this.untilSaved());
    this.wake();
  }

  private async untilSaved() {
    while (this.busy) {
      if (this.underWay.size) await Promise.all(this.underWay);
      else if (this.due) this.sendNow();
      else await new Promise<void>((resolve) => (this.wake = resolve));
    }
    this.run = null;
  }

  private sendNow() {
    const text = this.waiting;
    if (text === null) return;
    this.waiting = null;
    this.due = false;
    // The sign-in it was typed in is over: the server would refuse it, or take it as the next person's.
    const person = keptFor();
    if (person === null || person !== this.typedBy) return;
    const nth = ++this.sent;
    const request: Promise<void> = this.send(text).then(
      () => void this.underWay.delete(request),
      (error) => {
        this.underWay.delete(request);
        if (this.waiting === null && nth === this.sent) this.failed(error);
      },
    );
    this.underWay.add(request);
  }
}

/** What can be typed in on the page shown, and what of it is still being saved after that is gone, by the page's id. */
const fields = new Set<{ page: string; saver: TextSaver }>();

/** Resolves once the server has all that was typed into the page's title and description, or has refused it. */
export async function textsSaved(page: string): Promise<void> {
  await Promise.all([...fields].filter((f) => f.page === page).map((f) => f.saver.flush()));
}

/**
 * The title or the description of a page in a field: `text` is what stands there, `type` takes what is typed and has `save`
 * store it, and `flush` stores it at once. A text changed elsewhere shows, but never over one that isn't stored yet: the
 * answer to an earlier save would otherwise take away the letters typed since.
 */
export function usePageText<F extends "title" | "description">(page: Pick<PageDetail, "id" | F>, field: F, save: (text: string) => Promise<unknown>) {
  const qc = useQueryClient();
  const stored: string = page[field];
  const [text, setText] = useState(stored);
  const latest = useRef({ stored, save, gone: false });
  useEffect(() => void Object.assign(latest.current, { stored, save }));

  const [saver] = useState(() => {
    const failed = (error: unknown) => {
      const { stored, gone } = latest.current;
      // Nobody is there any more to be told that the sign-in is over, or the page.
      if (gone && error instanceof ApiError && [401, 403, 404].includes(error.status)) return;
      void showAlert(error instanceof Error ? error.message : String(error));
      setText(stored);
      void qc.invalidateQueries({ queryKey: keys.page(page.id), exact: true });
    };
    // As a mutation, so that a sign-out waits for it (session.tsx), also once the field is gone.
    const during = (run: () => Promise<void>) => qc.getMutationCache().build(qc, { mutationKey: ["page-text"], mutationFn: run }).execute(undefined);
    return new TextSaver((value) => latest.current.save(value), failed, during);
  });

  // An effect, and not a text worked out from what was typed and what is stored: who reads the page hears of a save a
  // moment after it is over, and would see the old text for that moment, with the cursor at its end.
  useEffect(() => {
    if (!saver.busy) setText(stored);
  }, [saver, stored]);

  useEffect(() => {
    const shown = latest.current;
    shown.gone = false;
    const entry = { page: page.id, saver };
    fields.add(entry);
    const hidden = () => document.visibilityState === "hidden" && void saver.flush();
    window.addEventListener("visibilitychange", hidden);
    const stop = onPageLeft(() => void saver.flush());
    return () => {
      shown.gone = true;
      window.removeEventListener("visibilitychange", hidden);
      void saver.flush().then(() => {
        stop();
        fields.delete(entry);
      });
    };
  }, [saver, page.id]);

  return {
    text,
    type: (value: string) => {
      setText(value);
      saver.type(value);
    },
    flush: () => saver.flush(),
  };
}

/**
 * What follows the answer to a change of a page's settings, made on the page or in the side panel: the copy held by now has
 * the change, and the lists that show it are read again, without being waited for.
 */
export function pageSaved(qc: QueryClient, page: Pick<PageDetail, "id" | "kind" | "parentId">, patch: Partial<PageDetail>) {
  const queryKey = keys.page(page.id);
  // A read under way may have found the page as it was before, and would put that back.
  const crossed = qc.isFetching({ queryKey, exact: true }) > 0;
  qc.setQueryData<PageDetail>(queryKey, (old) => (old ? { ...old, ...patch } : old));
  if (crossed) void qc.invalidateQueries({ queryKey, exact: true });
  void qc.invalidateQueries({ queryKey: ["pages"] });
  void qc.invalidateQueries({ queryKey: keys.shared });
  if (page.kind === "database") void qc.invalidateQueries({ queryKey: dbKey(page.id) });
  if (page.kind === "row" && page.parentId) void qc.invalidateQueries({ queryKey: dbKey(page.parentId) });
}
