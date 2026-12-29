import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { t } from "@whispmind/shared";
import { goToPage } from "../ai/links";
import { copyText } from "../lib/browser";
import { askConfirm } from "../lib/confirm";
import { inlineText, parseMarkdown, type Block, type Inline, type LinkTarget } from "../lib/markdownLite";
import { dirFor, textDirection, type Dir } from "../lib/direction";

/** What a reader of the text may do with it, beyond reading. */
export interface MarkdownProps {
  /** The text, as Markdown. Drawn as React elements, never as HTML: what it holds can not run in the page. */
  text: string;
  /**
   * Draws a page cited by its number ([2]). Returns the element to show, or nothing when the number is not a source:
   * the citation then stays text. `key` is for the element.
   */
  cite?: (n: number, key: string) => ReactNode;
  /**
   * Called with the address of an external link when it is clicked, instead of the usual question ("Open this
   * address?") and the new tab. The caller then does both itself, or whatever else it wants.
   */
  onExternalLink?: (url: string) => void;
  className?: string;
}

const link = "text-blue-700 underline decoration-blue-700/40 underline-offset-2 hover:decoration-blue-700 dark:text-blue-400 dark:decoration-blue-400/40";
const headings = ["text-lg", "text-base", "text-[15px]", "text-sm", "text-sm", "text-sm"];

/** Markdown drawn as the app's own elements: for text written by a program (a plugin's chat answers). */
export function Markdown({ text, cite, onExternalLink, className = "" }: MarkdownProps) {
  const blocks = useMemo(() => parseMarkdown(text, { origin: typeof location === "undefined" ? undefined : location.origin }), [text]);
  const env: Env = { cite, onExternalLink };
  return <div dir={dirFor(text)} className={`wm-markdown min-w-0 break-words ${className}`}>{blocks.map((b, i) => block(b, i, env, false))}</div>;
}

interface Env {
  cite?: MarkdownProps["cite"];
  onExternalLink?: MarkdownProps["onExternalLink"];
}

/** A list stands on the side of its first text with a letter; without one, on that of the answer. */
function listDirection(items: { children: Block[] }[]): Dir | null {
  for (const { children } of items)
    for (const b of children) {
      const dir = b.type === "list" ? listDirection(b.items) : b.type === "paragraph" || b.type === "heading" ? textDirection(inlineText(b.children)) : null;
      if (dir) return dir;
    }
  return null;
}

function block(b: Block, key: number, env: Env, tight: boolean): ReactNode {
  switch (b.type) {
    case "heading": {
      const level = Math.min(6, Math.max(3, b.level + 2));
      const Tag = `h${level}` as "h3";
      return (
        <Tag key={key} dir={dirFor(inlineText(b.children))} className={`mt-3 mb-1 font-semibold first:mt-0 ${headings[b.level - 1]}`}>
          {inlines(b.children, env, `${key}`)}
        </Tag>
      );
    }
    case "paragraph":
      // In a list whose items touch each other, the text sits directly in the item. It stays beside its bullet, whichever way it reads.
      return tight ? <bdi key={key}>{inlines(b.children, env, `${key}`)}</bdi> : (
        <p key={key} dir={dirFor(inlineText(b.children))} className="my-2 first:mt-0 last:mb-0">
          {inlines(b.children, env, `${key}`)}
        </p>
      );
    case "list": {
      const Tag = b.ordered ? "ol" : "ul";
      return (
        <Tag key={key} dir={listDirection(b.items) ?? undefined} start={b.ordered && b.start !== 1 ? b.start : undefined} className={`my-2 ms-5 first:mt-0 last:mb-0 ${b.ordered ? "list-decimal" : "list-disc"} marker:text-neutral-400`}>
          {b.items.map((item, n) => (
            <li key={n} className={`${b.tight ? "" : "my-1"} ${item.checked === null ? "" : "-ms-5 flex list-none items-baseline gap-2"}`}>
              {item.checked !== null && <input type="checkbox" checked={item.checked} disabled readOnly className="shrink-0 translate-y-0.5" />}
              {item.checked === null ? (
                item.children.map((c, m) => block(c, m, env, b.tight))
              ) : (
                <div className="min-w-0">{item.children.map((c, m) => block(c, m, env, b.tight))}</div>
              )}
            </li>
          ))}
        </Tag>
      );
    }
    case "quote":
      return (
        <blockquote key={key} className="my-2 border-s-2 border-neutral-300 ps-3 text-neutral-600 first:mt-0 last:mb-0 dark:border-neutral-600 dark:text-neutral-400">
          {b.children.map((c, n) => block(c, n, env, false))}
        </blockquote>
      );
    case "code":
      return <CodeBlock key={key} lang={b.lang} text={b.text} />;
    case "table":
      // Words stay whole and a column keeps a readable width, whatever the text around it says about breaking words: a
      // table too wide for its place scrolls sideways in it.
      return (
        <div key={key} className="my-2 max-w-full overflow-x-auto first:mt-0 last:mb-0">
          <table className="min-w-full border-collapse text-sm break-normal">
            <thead>
              <tr>
                {b.header.map((cell, c) => (
                  <th key={c} dir={textDirection(inlineText(cell)) ?? undefined} style={{ textAlign: b.align[c] ?? undefined }} className="min-w-20 border border-neutral-200 bg-neutral-50 px-2 py-1 text-start font-semibold dark:border-neutral-700 dark:bg-neutral-800">
                    {inlines(cell, env, `${key}h${c}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td key={c} dir={dirFor(inlineText(cell))} style={{ textAlign: b.align[c] ?? undefined }} className="min-w-20 border border-neutral-200 px-2 py-1 align-top dark:border-neutral-700">
                      {inlines(cell, env, `${key}r${r}c${c}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "rule":
      return <hr key={key} className="my-3 border-neutral-200 dark:border-neutral-700" />;
  }
}

function inlines(nodes: Inline[], env: Env, path: string): ReactNode[] {
  return nodes.map((n, i) => {
    const key = `${path}.${i}`;
    switch (n.type) {
      case "text":
        return n.text;
      case "br":
        return <br key={key} />;
      case "code":
        return (
          <code key={key} className="rounded bg-neutral-100 px-1 py-0.5 font-mono text-[0.9em] break-words dark:bg-neutral-800">
            {n.text}
          </code>
        );
      case "strong":
        return <strong key={key}>{inlines(n.children, env, key)}</strong>;
      case "em":
        return <em key={key}>{inlines(n.children, env, key)}</em>;
      case "del":
        return <del key={key}>{inlines(n.children, env, key)}</del>;
      case "link":
        return <Linked key={key} target={n.target} env={env} label={inlines(n.children, env, key)} text={inlineText(n.children)} />;
      case "image": {
        // Never an <img>: a picture could be a way to send what the reader sees to another site. Its address is a link.
        const label = n.alt.trim() ? t("markdown.imageNamed", { name: n.alt.trim() }) : t("markdown.image");
        return n.target ? <Linked key={key} target={n.target} env={env} label={label} text={label} /> : label;
      }
      case "cite": {
        const links = env.cite ? n.numbers.map((num, j) => env.cite!(num, `${key}.${j}`)) : [];
        if (links.length && links.every(Boolean)) return links.map((l, j) => (j ? [", ", l] : l));
        return n.raw;
      }
    }
  });
}

/** A link: the reader sees where an external one goes, and it opens after a question that names the whole address. */
function Linked({ target, env, label, text }: { target: LinkTarget; env: Env; label: ReactNode; text: string }) {
  if (target.kind === "page") {
    return (
      <a
        href={target.href}
        className={link}
        onClick={(e) => {
          // A plain click moves within the app; the others (new tab, window…) are the browser's.
          if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          goToPage(target.href);
        }}
      >
        {label}
      </a>
    );
  }
  if (target.kind === "mail") {
    return (
      <>
        <a href={`mailto:${target.address}`} className={link}>
          {label}
        </a>
        {text !== target.address && <span className="ms-1 text-[11px] text-neutral-500">({target.address})</span>}
      </>
    );
  }
  // A button rather than a link with an address: a middle click or "open in a new tab" must not skip the question.
  return (
    <>
      <button
        type="button"
        title={target.url}
        className={`${link} cursor-pointer text-start`}
        onClick={() => {
          if (env.onExternalLink) env.onExternalLink(target.url);
          else void askConfirm(t("markdown.openExternal", { url: target.url }), { confirmLabel: t("common.open") }).then((ok) => ok && window.open(target.url, "_blank", "noopener,noreferrer"));
        }}
      >
        {label}
      </button>
      <span className="ms-1 text-[11px] text-neutral-500">({target.host})</span>
    </>
  );
}

function CodeBlock({ lang, text }: { lang: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <div className="my-2 overflow-hidden rounded-md border border-neutral-200 bg-neutral-50 first:mt-0 last:mb-0 dark:border-neutral-700 dark:bg-neutral-800/60">
      <div className="flex items-center justify-between gap-2 border-b border-neutral-200 px-2 py-0.5 text-[11px] text-neutral-500 dark:border-neutral-700">
        <span className="truncate">{lang}</span>
        <button
          type="button"
          className="flex items-center gap-1 rounded px-1 py-0.5 hover:bg-neutral-200/60 dark:hover:bg-neutral-700/60"
          onClick={() =>
            void copyText(text).then((ok) => {
              if (!ok) return;
              setCopied(true);
              window.clearTimeout(timer.current);
              timer.current = window.setTimeout(() => setCopied(false), 1500);
            })
          }
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          {copied ? t("common.copied") : t("common.copy")}
        </button>
      </div>
      <pre className="overflow-x-auto p-2 text-[13px] leading-snug">
        <code className="font-mono">{text}</code>
      </pre>
    </div>
  );
}
