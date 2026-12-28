// A stand-in for the AI service of the clip "ask": it speaks like a server compatible with OpenAI's API. It knows
// nothing by itself: an answer is a line of the pages the app sent with the question, a change is about a list the app
// named. When no page it was sent holds the answer, it asks the app to search the person's pages, as a model does, and
// answers from what comes back. Searching the pages, naming the source and changing the list is the app's own work.
import { createServer } from "node:http";
import { by, t } from "../lib/words.mjs";

/** Where the scenes find it. A test asks for any port that is free. */
const PORT = Number(process.env.SERVICE_PORT ?? 9000);
/** Between two words, in ms. Slow, as filming takes longer than the clip lasts. */
const PACE = 120;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** The words that say what a question is about, without their endings: "rains" finds "rain". */
const COMMON = new Set(by({ en: "what when where which happen does will with from this that have about there their", de: "was wann wenn wird werden machen passiert" }).split(" "));
/** How somebody asks for a new row: what it is, and the list. */
const ADD = by({ en: /^add (.+) to the (.+)/i, de: /^setz (.+) auf die (\p{L}+)/iu });
/** "If it rains, dinner moves" answers "What do we do if it rains?" with "Dinner moves": what the first words become. */
const IF = by({ en: [/^if [^,]+, /i, ""], de: [/^wenn [^,]+, /i, "dann "] });
const stems = (text) => (text.toLowerCase().match(/\p{L}{4,}/gu) ?? []).map((w) => w.replace(/s$/, "")).filter((w) => !COMMON.has(w));

/** How the app begins the message that brings what it looked up, and the line of it that repeats the question. */
const RESULTS = "Results of what you asked for:";
const ASKED = /^Their question was: (.*)$/m;

/** The blocks of material in a message: their attributes and their text. */
const blocksOf = (text) =>
  [...text.matchAll(/<(material-\w+) ([^>]*)>\n([\s\S]*?)\n<\/\1>/g)].map(([, , head, body]) => ({
    ...Object.fromEntries([...head.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]])),
    body,
  }));

/** What a model would write: the text, then what it tells the app, in the tag it was given for that. */
function answer(messages) {
  const [system, sent] = [messages[0].content, messages.at(-1).content];
  const act = /<(act-\w+)>/.exec(system)?.[1];
  // The message with the question ends with it. The one with what was looked up for the answer says it again.
  const looked = sent.startsWith(RESULTS);
  const blocks = blocksOf(sent);
  const question = looked ? (ASKED.exec(sent)?.[1] ?? "") : sent.trim().split("\n").at(-1);

  const add = ADD.exec(question);
  const list = add && blocks.find((b) => b.kind === "database" && b.title.toLowerCase() === add[2].toLowerCase());
  if (list) {
    const [, title] = /^- (.+) \(title\)$/m.exec(list.body);
    const other = t("Other");
    const [, choice] = new RegExp(`^- (.+) \\(select: .*\\b${other}\\b.*\\)$`, "m").exec(list.body) ?? [];
    const row = { values: { [title]: add[1], ...(choice && { [choice]: other }) } };
    const change = { tool: "add_database_row", arguments: { database: list.ref, rows: [row] }, summary: t("Adds {what}", { what: add[1] }) };
    return `${t("{what} for the shopping list.", { what: add[1] })}\n<${act}>${JSON.stringify({ changes: [change] })}`;
  }

  const about = stems(question.split(by({ en: /\bif\b/, de: /\bwenn\b/ })).at(-1)); // "What do we do if it rains?" is about the rain.
  for (const page of blocks.filter((b) => b.n)) {
    const line = page.body.split("\n").find((l) => stems(l).some((w) => about.includes(w)));
    if (!line) continue;
    const said = line.replace(/^[-*\s]+/, "").replace(...IF);
    return `${said[0].toUpperCase()}${said.slice(1)} [${page.n}]`;
  }
  // Nothing about it yet: the app is asked to search the pages, once, and where it says that it can.
  if (looked || !about.length || !system.includes('{"find":')) return t("Your pages don't say.");
  return `<${act}>${JSON.stringify({ tools: [{ find: about.join(" ") }] })}`;
}

/** The service itself, for a test to close. */
export const service = createServer(async (req, res) => {
  let raw = "";
  for await (const part of req) raw += part;
  if (!req.url.endsWith("/chat/completions")) return res.writeHead(404).end();
  const piece = (content, finish = null) => res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content }, finish_reason: finish }] })}\n\n`);
  const messages = JSON.parse(raw).messages;
  res.writeHead(200, { "content-type": "text/event-stream" });
  const [text, told] = answer(messages).split(/(?=<act-)/);
  for (const word of (text.startsWith("<") ? "" : text).match(/\S+\s*/g) ?? []) {
    piece(word);
    await wait(PACE);
  }
  piece(told ?? (text.startsWith("<") ? text : ""), "stop");
  res.end("data: [DONE]\n\n");
}).listen(PORT, () => console.log(`Listening on ${service.address().port}`));
