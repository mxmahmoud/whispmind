import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { EditorView, NodeView } from "@tiptap/pm/view";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import { Braces, Search, Type } from "lucide-react";
import { t, type DatabaseProperty } from "@whispmind/shared";
import { Button } from "../components/ui";
import { forInputMethod } from "../lib/focus";
import { CalculationHelper } from "./CalculationHelper";
import { fieldVariables, type InsertTarget } from "./InsertVariable";
import { atOf, closeAt, createState, insertText, openOf, OUTSIDE, pasteText, replaceAll, selectedValue, setOpen, textOf, type FieldHost } from "./valueDoc";
import { CALCULATION, entriesFor, movedTo, optionId, rawOf, useEscape, ValueList, type ListEntry } from "./ValueList";
import { editorView, setValuesAsText } from "./valueMode";
import { formulaIn, grouped, saidAs, shown, wrongWith, type Shown, type ValueContext, type ValueOffer } from "./values";
import { dirFor } from "../lib/direction";

/*
 * The fields that take values. In the one, a value stands as its name, and a press on it shows what it is (ValueField); in the
 * other, the text stands with its braces (PlainField), for those who write them and for a browser that lacks what the first
 * needs. Both have the same buttons and the same list under them. What they report is the text with its braces.
 */

export const inputClass =
  "w-full rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900";
/** A box that opens under a field. */
const BOX = "mt-1 space-y-2 rounded-md border border-neutral-200 bg-white p-3 text-sm dark:border-neutral-700 dark:bg-neutral-900";
const SMALL =
  "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-neutral-600 outline-none hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-neutral-400/60 max-md:min-h-11 dark:text-neutral-300 dark:hover:bg-neutral-800";

export interface FieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  placeholder?: string;
  label: string;
  /** The only values this field takes. */
  only?: readonly string[];
  /** Values this field takes on top of the others. */
  extra?: readonly string[];
  /** The most characters of its text, with the braces. */
  max?: number;
  target: InsertTarget;
  /** It took the place of the field that had the focus. */
  focus: boolean;
}

interface Range {
  from: number;
  to: number;
}
/**
 * What is open under the field: the list by its button, or a new calculation. `range`: what it is to take the place of;
 * `searching`: the list has its search, with the keyboard in it.
 */
type Tool = { kind: "list"; range?: Range; searching: boolean } | { kind: "calculation"; range?: Range } | null;

/** With a mouse there is a keyboard to search with; on a touch screen it would cover the list. */
const hasKeyboard = () => !!window.matchMedia?.("(hover: hover)").matches;
/** The field keeps the focus and the cursor, and a phone its keyboard. */
const stay = (e: { preventDefault: () => void }) => e.preventDefault();

const columnsOf = (offers: readonly ValueOffer[]): DatabaseProperty[] => [...new Set(offers.flatMap((o) => o.column ?? []))].filter((c) => c.type !== "button");

/** What a field takes, and what it knows of. */
function useField({ only, extra, target }: FieldProps) {
  const offers = grouped(fieldVariables(target.offers, only, extra));
  const calculation = target.formula && !only;
  const context: ValueContext = { offers: target.offers, only, extra };
  return { offers, calculation, context, columns: columnsOf(target.offers), takesAny: calculation || offers.length > 0 };
}

/** The buttons under a field, and what they open. */
function Tools({
  field,
  asText,
  tool,
  setTool,
  insert,
  back,
  children,
}: {
  field: ReturnType<typeof useField>;
  asText: boolean;
  tool: Tool;
  setTool: (tool: Tool) => void;
  insert: (raw: string, range?: Range) => void;
  /** Gives the keyboard back to the field. */
  back: () => void;
  children?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const list = tool?.kind === "list" ? tool : null;
  const close = () => {
    // The keyboard was in what goes: back to the text.
    if (box.current?.contains(document.activeElement)) back();
    setTool(null);
  };
  const choose = (entry: ListEntry) => (entry === CALCULATION ? setTool({ kind: "calculation", range: tool?.range }) : insert(rawOf(entry), tool?.range));
  return (
    <div ref={box}>
      <div className="mt-1 flex flex-wrap justify-end gap-x-1">
        {list && !list.searching && (
          <button type="button" onMouseDown={stay} onClick={() => setTool({ ...list, searching: true })} className={SMALL} data-value-search-open>
            <Search size={14} aria-hidden /> {t("value.search")}
          </button>
        )}
        <button type="button" onMouseDown={stay} onClick={() => setValuesAsText(!asText)} className={SMALL} data-values-as-text={asText}>
          <Type size={14} aria-hidden /> {t(asText ? "value.asNames" : "value.asText")}
        </button>
        <button
          type="button"
          aria-expanded={!!list}
          onMouseDown={stay}
          onClick={() => (list ? close() : setTool({ kind: "list", searching: hasKeyboard() }))}
          className={SMALL}
          data-insert-variable
        >
          <Braces size={14} aria-hidden /> {t("routine.variable.insert")}
        </button>
      </div>
      {list && <OwnList field={field} searching={list.searching} onChoose={choose} onClose={close} />}
      {tool?.kind === "calculation" && (
        <Box close={close}>
          <CalculationHelper expression={null} columns={field.columns} onInsert={(raw) => insert(raw, tool.range)} focus={hasKeyboard()} />
        </Box>
      )}
      {children}
    </div>
  );
}

/** The list that the button opens, with its own search. */
function OwnList({ field, searching, onChoose, onClose }: { field: ReturnType<typeof useField>; searching: boolean; onChoose: (entry: ListEntry) => void; onClose: () => void }) {
  const [words, setWords] = useState("");
  const [active, setActive] = useState(0);
  const entries = entriesFor(field.offers, words, field.calculation);
  return (
    <ValueList
      id="value-list"
      entries={entries}
      words={words}
      active={Math.min(active, Math.max(0, entries.length - 1))}
      onActive={setActive}
      onChoose={onChoose}
      onClose={onClose}
      searching={searching}
      onSearch={(typed) => {
        setWords(typed);
        setActive(0);
      }}
    />
  );
}

function Box({ close, children }: { close: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEscape(close);
  useEffect(() => {
    box.current?.scrollIntoView?.({ block: "nearest" });
  }, []);
  return (
    <div ref={box} className={BOX} data-value-box>
      {children}
    </div>
  );
}

const Full = ({ max }: { max: number }) => (
  <p role="status" className="mt-1 text-xs text-amber-700 dark:text-amber-400" data-value-full>
    {t("value.full", { count: max })}
  </p>
);

/** The field with the text as it is stored. */
export function PlainField(props: FieldProps) {
  const { id, value, onChange, multiline, placeholder, label, max, target, focus } = props;
  const field = useField(props);
  const [tool, setTool] = useState<Tool>(null);
  const [full, setFull] = useState(false);
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const here = target.field === id;
  useEffect(() => {
    if (focus) ref.current?.focus();
  }, [focus]);
  useEffect(() => {
    if (!here) setTool(null);
  }, [here]);

  const change = (text: string, cursor?: number) => {
    const el = ref.current;
    // Refused as a whole: cut off, it could end in the middle of a value.
    const refused = max !== undefined && text.length > max && text.length > value.length;
    setFull(refused);
    if (!refused) onChange(text);
    const to = refused ? Math.max(0, (el?.selectionStart ?? value.length) - (cursor === undefined ? text.length - value.length : 0)) : cursor;
    if (to === undefined) return;
    requestAnimationFrame(() => {
      if (cursor !== undefined) el?.focus();
      el?.setSelectionRange(to, to);
    });
  };
  const insert = (raw: string) => {
    const el = ref.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    setTool(null);
    change(value.slice(0, start) + raw + value.slice(end), start + raw.length);
  };
  const shared = {
    ref,
    value,
    placeholder,
    "aria-label": label,
    className: inputClass,
    onFocus: () => target.focus(id),
    onChange: (e: { target: { value: string } }) => change(e.target.value),
  };
  // The wrapper stays whether the buttons are there or not: a field drawn anew would lose the focus.
  return (
    <span className="block">
      {multiline ? <textarea rows={3} {...shared} /> : <input {...shared} />}
      {full && max !== undefined && <Full max={max} />}
      {here && field.takesAny && <Tools field={field} asText tool={tool} setTool={setTool} insert={insert} back={() => ref.current?.focus()} />}
    </span>
  );
}

/** What the values in the text are drawn by. */
interface ValueLook {
  shown: (raw: string) => Shown;
  /** The place of the one whose panel is open. */
  open: () => number | null;
  views: Set<ValueView>;
}

const CHIP = "mx-px inline-block max-w-[24em] cursor-pointer truncate rounded px-1 align-bottom";
const FINE = "bg-blue-100 text-blue-900 dark:bg-blue-900/60 dark:text-blue-100";
const WRONG = "bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-100";

/** A value in the text: its name, with a sign where nothing would be written. */
class ValueView implements NodeView {
  readonly dom = document.createElement("span");
  private drawn = "";
  constructor(
    private node: ProseMirrorNode,
    private readonly place: () => number | undefined,
    private readonly look: ValueLook,
  ) {
    this.dom.setAttribute("role", "button");
    look.views.add(this);
    this.draw();
  }
  /** Again when what it stands for has got another name, or its panel opens. */
  draw() {
    const raw = this.node.attrs.raw as string;
    const seen = this.look.shown(raw);
    const wrong = wrongWith(seen);
    const open = this.place() === this.look.open();
    const drawn = JSON.stringify([raw, seen, wrong, open]);
    if (drawn === this.drawn) return;
    this.drawn = drawn;
    this.dom.className = `${CHIP} ${wrong ? WRONG : FINE} ${open ? "ring-2 ring-blue-500" : ""}`;
    this.dom.textContent = `${wrong ? "⚠\ufe0e " : seen.group === "calculation" ? "∑ " : ""}${seen.label}`;
    this.dom.title = wrong ?? seen.label;
    this.dom.setAttribute("aria-label", saidAs(seen));
    this.dom.dataset.value = raw;
    this.dom.dataset.state = seen.state;
  }
  update(node: ProseMirrorNode) {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.draw();
    return true;
  }
  ignoreMutation() {
    return true;
  }
  destroy() {
    this.look.views.delete(this);
  }
}

/**
 * Home and End where the line begins or ends with a value: Firefox would put the cursor inside of it, where nothing can be typed.
 * Any other line is left to the browser.
 */
function toLineEnd(view: EditorView, { key, shiftKey, ctrlKey, metaKey, altKey }: KeyboardEvent): boolean {
  if ((key !== "Home" && key !== "End") || ctrlKey || metaKey || altKey) return false;
  const { doc, selection, tr } = view.state;
  const { top, bottom } = view.coordsAtPos(selection.head);
  const { left, right } = view.dom.getBoundingClientRect();
  const at = view.posAtCoords({ left: key === "Home" ? left + 1 : right - 1, top: (top + bottom) / 2 });
  const to = at && doc.resolve(at.pos);
  if (!to?.parent.isTextblock || (key === "Home" ? to.nodeAfter : to.nodeBefore)?.type.name !== "value") return false;
  view.dispatch(tr.setSelection(TextSelection.create(doc, shiftKey ? selection.anchor : to.pos, to.pos)).scrollIntoView());
  return true;
}

/** What the page draws of the editor's state. */
interface Seen {
  at: ReturnType<typeof atOf>;
  open: ReturnType<typeof openOf>;
  empty: boolean;
}

/** The field with the values as names. */
export function ValueField(props: FieldProps) {
  const { id, value, onChange, multiline = false, placeholder, label, max, target, focus } = props;
  const field = useField(props);
  const listId = `${id}-values`;
  const here = target.field === id;
  const [tool, setTool] = useState<Tool>(null);
  const [full, setFull] = useState(false);
  const [seen, setSeen] = useState<Seen>({ at: null, open: null, empty: !value });
  /** The entry of the list after an "@" that Enter takes, for the words it was chosen at. */
  const [chosen, setChosen] = useState({ words: "", index: 0 });
  /** The panel was opened by the keyboard, which goes on in it. */
  const [byKey, setByKey] = useState(false);

  const box = useRef<HTMLSpanElement>(null);
  const place = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  /** The text as the parent knows it. */
  const known = useRef(value);

  const at = here && field.takesAny ? seen.at : null;
  const entriesAt = (words: string) => entriesFor(field.offers, words, field.calculation);
  const entries = at ? entriesAt(at.words) : [];
  const active = at && chosen.words === at.words ? Math.min(chosen.index, entries.length - 1) : 0;

  const insert = (raw: string, range?: Range) => {
    const v = view.current;
    if (!v) return;
    v.dispatch(insertText(v.state, raw, range));
    setTool(null);
    v.focus();
  };
  const dispatchOpen = (pos: number | null) => view.current && view.current.dispatch(setOpen(view.current.state, pos));
  const closeList = () => view.current && atOf(view.current.state) && view.current.dispatch(closeAt(view.current.state));
  const choose = (entry: ListEntry, range: Range) => {
    if (entry !== CALCULATION) return insert(rawOf(entry), range);
    closeList();
    setTool({ kind: "calculation", range });
  };

  const now = { onChange, field, max, entriesAt, active, choose, focused: () => target.focus(id) };
  const latest = useRef(now);
  latest.current = now;
  const look = useRef<ValueLook>({
    shown: (raw) => shown(raw, latest.current.field.context),
    open: () => (view.current ? (openOf(view.current.state)?.from ?? null) : null),
    views: new Set(),
  });

  useLayoutEffect(() => {
    const host: FieldHost = {
      get max() {
        return latest.current.max;
      },
      onFull: () => setFull(true),
      finds: (words) => latest.current.entriesAt(words).length > 0,
      composing: () => view.current?.composing ?? false,
    };
    const openPanel = (v: EditorView, pos: number, withKey: boolean) => {
      setTool(null);
      setByKey(withKey);
      latest.current.focused();
      // Pressed, it is where the cursor goes too, and not what was selected before.
      const tr = setOpen(v.state, pos);
      v.dispatch(withKey ? tr : tr.setSelection(TextSelection.create(tr.doc, pos + 1)));
    };
    const made: EditorView = new (editorView())(place.current, {
      state: createState(known.current, multiline, host),
      nodeViews: { value: (node, _view, pos) => new ValueView(node, pos, look.current) },
      clipboardTextSerializer: (slice) => textOf(slice.content),
      dispatchTransaction(tr) {
        const { state, transactions } = made.state.applyTransaction(tr);
        made.updateState(state);
        const text = textOf(state.doc.content);
        if (transactions.some((one) => one.docChanged)) {
          setFull(false);
          // A range noted for what is open under the field may be another one now.
          setTool(null);
        }
        if (text !== known.current) {
          known.current = text;
          if (!tr.getMeta(OUTSIDE)) latest.current.onChange(text);
        }
        const next: Seen = { at: atOf(state), open: openOf(state), empty: !text };
        setSeen((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
        for (const one of look.current.views) one.draw();
      },
      handleKeyDown(v, event) {
        if (forInputMethod(event)) return false;
        const at = atOf(v.state);
        if (at) {
          const { active, entriesAt, choose } = latest.current;
          const entries = entriesAt(at.words);
          const to = movedTo(event.key, active, entries.length);
          if (to !== null) {
            setChosen({ words: at.words, index: to });
            return true;
          }
          const entry = entries[active];
          if (event.key === "Enter" && entry) {
            choose(entry, at);
            return true;
          }
        }
        const pos = event.key === "Enter" ? selectedValue(v.state) : null;
        if (pos === null) return toLineEnd(v, event);
        openPanel(v, pos, true);
        return true;
      },
      handleClickOn(v, _pos, node, nodePos, _event, direct) {
        if (!direct || node.type.name !== "value") return false;
        openPanel(v, nodePos, false);
        return true;
      },
      handleClick(v) {
        if (openOf(v.state)) v.dispatch(setOpen(v.state, null));
        return false;
      },
      // Plain text only: what a page or a mail looks like is nothing for a message.
      handlePaste(v, event, slice) {
        const text = event.clipboardData?.getData("text/plain") || textOf(slice.content);
        if (text) v.dispatch(pasteText(v.state, text));
        return true;
      },
      handleDrop(v, event, slice, moved) {
        if (moved) return false;
        const text = event.dataTransfer?.getData("text/plain") || textOf(slice.content);
        const to = v.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        if (text && to !== undefined) v.dispatch(pasteText(v.state, text, { from: to, to }));
        event.preventDefault();
        return true;
      },
      handleDOMEvents: {
        // The editor would take Escape for its own, and the dialog around the field never hear of it.
        keydown: (_v, event) => event.key === "Escape",
        focus: () => {
          latest.current.focused();
          return false;
        },
        blur: (v, event) => {
          if (atOf(v.state) && !box.current?.contains(event.relatedTarget as Node | null)) v.dispatch(closeAt(v.state));
          return false;
        },
        compositionend: (v) => {
          // Braces closed in the word are a value from here on.
          setTimeout(() => !v.isDestroyed && !v.composing && v.dispatch(v.state.tr), 30);
          return false;
        },
      },
    });
    view.current = made;
    for (const one of look.current.views) one.draw();
    return () => {
      view.current = null;
      made.destroy();
    };
  }, [multiline]);

  useEffect(() => {
    if (focus) view.current?.focus();
  }, [focus]);

  // The text was changed elsewhere: shown, and not reported as if it had been typed.
  useEffect(() => {
    const v = view.current;
    if (v && value !== known.current) v.dispatch(replaceAll(v.state, value));
  }, [value]);

  // What the values are called may have changed with anything around the field.
  useLayoutEffect(() => {
    const v = view.current;
    if (!v) return;
    v.setProps({
      attributes: {
        role: "textbox",
        tabindex: "0",
        "aria-label": label,
        "aria-multiline": String(multiline),
        "aria-describedby": `${id}-keys`,
        ...(placeholder ? { "aria-placeholder": placeholder } : {}),
        ...(at ? { "aria-autocomplete": "list", "aria-controls": listId, "aria-activedescendant": optionId(listId, active) } : {}),
        enterkeyhint: at ? "done" : multiline ? "enter" : "done",
        class: `${inputClass} value-field max-md:min-h-11 max-md:text-base ${multiline ? "max-h-72 min-h-19 overflow-y-auto" : ""}`,
        "data-value-field": multiline ? "lines" : "line",
      },
    });
    for (const one of look.current.views) one.draw();
  });

  // The buttons, and what they opened, are at one field only.
  useEffect(() => {
    if (here) return;
    setTool(null);
    const v = view.current;
    if (v && openOf(v.state)) v.dispatch(setOpen(v.state, null));
  }, [here]);

  return (
    // A press in the field is no press on the name around it, which would take the cursor away.
    <span ref={box} className="relative block" onClick={(e) => e.preventDefault()}>
      <div className="relative">
        {seen.empty && placeholder && (
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 truncate border border-transparent px-2 py-1.5 text-sm text-neutral-500 max-md:text-base">
            {placeholder}
          </div>
        )}
        <div ref={place} />
        <span id={`${id}-keys`} hidden>
          {value.includes("{{") && t("value.keyHint")}
        </span>
      </div>
      {/* What a press on the field's name reaches: a <label> knows no field like this one. */}
      <input tabIndex={-1} aria-hidden readOnly className="sr-only" onFocus={() => view.current?.focus()} data-value-label />
      {full && max !== undefined && <Full max={max} />}
      {here && field.takesAny && (
        <Tools
          field={field}
          asText={false}
          tool={tool}
          setTool={(next) => {
            closeList();
            if (next) dispatchOpen(null);
            setTool(next);
          }}
          insert={insert}
          back={() => view.current?.focus()}
        >
          {at && !tool && (
            <ValueList
              id={listId}
              entries={entries}
              words={at.words}
              active={active}
              onActive={(index) => setChosen({ words: at.words, index })}
              onChoose={(entry) => choose(entry, at)}
              onClose={closeList}
              searching={false}
              onSearch={() => {}}
            />
          )}
          {seen.open && !tool && (
            <ValuePanel
              key={seen.open.from}
              value={seen.open}
              field={field}
              focus={byKey}
              insert={insert}
              onReplace={(range) => {
                dispatchOpen(null);
                setTool({ kind: "list", range, searching: hasKeyboard() });
              }}
              onClose={(inside) => {
                dispatchOpen(null);
                if (inside) view.current?.focus();
              }}
            />
          )}
        </Tools>
      )}
    </span>
  );
}

/** What a value is, what is wrong with it, and what can be done: in place under the field. */
function ValuePanel({
  value: { raw, from, to },
  field,
  focus,
  insert,
  onReplace,
  onClose,
}: {
  value: Range & { raw: string };
  field: ReturnType<typeof useField>;
  focus: boolean;
  insert: (raw: string, range: Range) => void;
  onReplace: (range: Range) => void;
  /** `inside`: the keyboard was in it. */
  onClose: (inside: boolean) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus) firstControl(box)?.focus({ preventScroll: true });
  }, [focus]);
  const is = shown(raw, field.context);
  const wrong = wrongWith(is);
  const expression = formulaIn(raw);
  const range = { from, to };
  return (
    <Box close={() => onClose(!!box.current?.contains(document.activeElement))}>
      <div ref={box} className="space-y-2" role="group" aria-label={saidAs(is)} data-value-panel>
        <div className="flex flex-wrap items-baseline gap-x-3">
          <span dir={dirFor(is.label)} className="min-w-0 font-medium break-words">{is.label}</span>
          {is.example && <span className="text-xs text-neutral-500 dark:text-neutral-400">{is.example}</span>}
        </div>
        {wrong && <p className="text-xs text-amber-700 dark:text-amber-400">{wrong}</p>}
        <code className="block text-xs break-words text-neutral-500 dark:text-neutral-400">{raw}</code>
        {expression !== null && is.group === "calculation" && field.calculation && (
          <CalculationHelper expression={expression} columns={field.columns} onInsert={(next) => insert(next, range)} />
        )}
        <div className="flex flex-wrap gap-2">
          {is.instead && (
            <Button type="button" className="max-md:min-h-11" onClick={() => insert(is.instead!, range)} data-value-instead>
              {t("value.useComputed")}
            </Button>
          )}
          <Button type="button" variant="ghost" className="border border-neutral-200 max-md:min-h-11 dark:border-neutral-700" onClick={() => onReplace(range)} data-value-replace>
            {t("value.replace")}
          </Button>
          <Button type="button" variant="ghost" className="border border-neutral-200 max-md:min-h-11 dark:border-neutral-700" onClick={() => insert("", range)} data-value-remove>
            {t("common.remove")}
          </Button>
        </div>
      </div>
    </Box>
  );
}

const firstControl = (box: RefObject<HTMLElement | null>) => box.current?.querySelector<HTMLElement>("select, textarea, button");
