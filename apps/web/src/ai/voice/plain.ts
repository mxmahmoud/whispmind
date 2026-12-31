/**
 * What of an answer is read aloud: plain sentences, without the signs of Markdown, code, tables or addresses. The words put in
 * their place ("a link", "some code") and the cutting of sentences go by the language that is read in.
 */
import { tIn, type Locale } from "@whispmind/shared";
import { parseMarkdown, type Block, type Inline } from "../../lib/markdownLite";
import { voiceLanguage } from "./language";

/** A sentence longer than this is read in parts: a voice has to be stopped between two, and a service takes so much. */
const LONGEST = 400;
const ADDRESS = /(?:https?:\/\/|www\.)[^\s<>]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gi;
/** Code within a sentence that is a word of it (a key, a name), and not something to spell out. */
const WORDS = /^[\p{L}\p{N}][\p{L}\p{N} .,'’+-]{0,40}$/u;

function said(nodes: Inline[], language: Locale): string {
  return nodes
    .map((n) => {
      switch (n.type) {
        case "text":
          return n.text;
        case "code":
          return WORDS.test(n.text) ? n.text : tIn(language, "ai.voice.code");
        case "br":
          return "\n";
        case "strong":
        case "em":
        case "del":
        case "link":
          return said(n.children, language);
        case "image":
          return n.alt;
        case "cite":
          return "";
      }
    })
    .join("");
}

/** An address is named and not spelt out; the sign that ends the sentence after it stays. */
const withoutAddresses = (text: string, language: Locale) => text.replace(ADDRESS, (address) => tIn(language, "ai.voice.link") + (/[.,;:!?)]+$/.exec(address)?.[0] ?? ""));

/** Text without what is left of signs, tags and pictograms. */
const clean = (text: string) =>
  text
    .replace(/<\/?[a-z][^<>]*>/gi, " ")
    .replace(/[*`~|\\_]+/g, " ")
    .replace(/\p{Extended_Pictographic}|\u{FE0F}|\u{200D}|\u{20E3}/gu, "")
    .replace(/\s+/g, " ")
    .replace(/ ([.,])(?=\s|$)/g, "$1")
    .trim();

/** Cuts a long sentence where a voice may breathe: after a comma, else between words. */
function parts(sentence: string): string[] {
  const out: string[] = [];
  let rest = sentence;
  while (rest.length > LONGEST) {
    const head = rest.slice(0, LONGEST);
    const comma = Math.max(head.lastIndexOf(", "), head.lastIndexOf("; "), head.lastIndexOf(": "));
    const at = comma > LONGEST / 3 ? comma + 1 : head.lastIndexOf(" ") > 0 ? head.lastIndexOf(" ") : LONGEST;
    out.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/**
 * German writes an ordinal with a point: what ends in "Freitag, 1." goes on with "Januar", and "im 2." with "Stock". Behind "Zimmer 4." another
 * sentence begins, and joined to that one a voice would read the number as an ordinal.
 */
const MONTHS = "januar jänner februar märz april mai juni juli august september oktober november dezember jan feb apr aug sep sept okt nov dez".split(" ");
const NUMBER_LAST = /(?<![\p{L}\p{N}.,])\d{1,2}\.\s*$/u;
const ORDINAL_LAST = /(?<!\p{L})(?:am|im|vom|zum|zur|der|die|das|den|dem|des)\s\d{1,2}\.\s*$/iu;
/** Whether a sentence goes on behind such a number. Of a word that is still being written it is enough that it may become a month. */
function goesOn(sentence: string, next: string): boolean {
  if (ORDINAL_LAST.test(sentence)) return true;
  const [, word, rest] = /^\s*(\p{L}*)(.*)$/su.exec(next)!;
  return NUMBER_LAST.test(sentence) && MONTHS.some((month) => (rest ? month === word!.toLowerCase() : month.startsWith(word!.toLowerCase())));
}

/** The sentences of a text; a line of its own (an entry of a list) is one, also without a full stop. */
function sentences(text: string, language: Locale): string[] {
  const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(language, { granularity: "sentence" }) : null;
  // The addresses first: they have dots and question marks of their own.
  return withoutAddresses(text, language).split("\n").flatMap((line) => {
    const cut = segmenter ? [...segmenter.segment(line)].map((s) => s.segment) : (line.match(/[^.!?…]+(?:[.!?…]+(?=\s|$)|$)/g) ?? []);
    const all: string[] = [];
    for (const one of cut) {
      if (language === "de" && all.length && goesOn(all.at(-1)!, one)) all.push(all.pop()! + one);
      else all.push(one);
    }
    return all.map(clean).filter((s) => /[\p{L}\p{N}]/u.test(s)).flatMap(parts);
  });
}

function ofBlock(b: Block, language: Locale): string[] {
  switch (b.type) {
    case "heading":
    case "paragraph":
      return sentences(said(b.children, language), language);
    case "list":
      return b.items.flatMap((item) => item.children.flatMap((child) => ofBlock(child, language)));
    case "quote":
      return b.children.flatMap((child) => ofBlock(child, language));
    case "code":
      return [tIn(language, "ai.voice.code")];
    case "table":
      return [tIn(language, "ai.voice.table", { count: b.rows.length })];
    case "rule":
      return [];
  }
}

/**
 * The sentences of an answer that can be read by now. While it is still being written (`done` false), what may yet change
 * is left out: its last sentence, and a table or code not closed yet. A sentence given once stays as it is and in its place
 * (it may be missing for a moment, while the next entry of a list begins), so that a reader only has to remember how many
 * it has read. `language`: the one it is read in; absent: the one listened in.
 */
export function sentencesToRead(answer: string, done: boolean, language: Locale = voiceLanguage()): string[] {
  const blocks = parseMarkdown(answer);
  const of = (b: Block) => ofBlock(b, language);
  if (done) return blocks.flatMap(of);
  const last = blocks.pop();
  const before = blocks.flatMap(of);
  if (!last || last.type === "code" || last.type === "table" || last.type === "rule") return before;
  // The first line of a table looks like a paragraph until the next one comes.
  if (last.type === "paragraph" && /^\s*\|/.test(said(last.children, language))) return before;
  return [...before, ...of(last).slice(0, -1)];
}
