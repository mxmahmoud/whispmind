// A stand-in for the AI service of the clip "ask": it speaks like a server compatible with OpenAI's API. It knows
// nothing by itself: an answer is a line of the pages the app sent with the question, a change is about a list the app
// named. Looking up the pages, naming the source and changing the list is the app's own work.
import { createServer } from "node:http";

const PORT = 9000;
/** Between two words, in ms. Slow, as filming takes longer than the clip lasts. */
const PACE = 120;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** The words that say what a question is about, without their endings: "rains" finds "rain". */
const COMMON = new Set("what when where which happen does will with from this that have about there their".split(" "));
const stems = (text) => (text.toLowerCase().match(/[a-z]{4,}/g) ?? []).map((w) => w.replace(/s$/, "")).filter((w) => !COMMON.has(w));

/** The blocks of material in a question: their attributes and their text. */
const blocksOf = (text) =>
  [...text.matchAll(/<(material-\w+) ([^>]*)>\n([\s\S]*?)\n<\/\1>/g)].map(([, , head, body]) => ({
    ...Object.fromEntries([...head.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]])),
    body,
  }));

/** What a model would write: the text, then what it tells the app, in the tag it was given for that. */
function answer(messages) {
  const act = /<(act-\w+)>/.exec(messages[0].content)?.[1];
  const sent = messages.at(-1).content;
  const blocks = blocksOf(sent);
  const question = sent.trim().split("\n").at(-1);

  const add = /^add (.+) to the (\w+)/i.exec(question);
  const list = add && blocks.find((b) => b.kind === "database" && b.title.toLowerCase() === add[2].toLowerCase());
  if (list) {
    const [, title] = /^- (.+) \(title\)$/m.exec(list.body);
    const [, choice] = /^- (.+) \(select: .*\bOther\b.*\)$/m.exec(list.body) ?? [];
    const row = { values: { [title]: add[1], ...(choice && { [choice]: "Other" }) } };
    const change = { tool: "add_database_row", arguments: { database: list.ref, rows: [row] }, summary: `Adds ${add[1]}` };
    return `${add[1]} for the ${list.title.toLowerCase()} list.\n<${act}>${JSON.stringify({ changes: [change] })}`;
  }

  const about = stems(question);
  for (const page of blocks.filter((b) => b.n)) {
    const line = page.body.split("\n").find((l) => stems(l).some((w) => about.includes(w)));
    if (!line) continue;
    // "If it rains, the swap moves" answers "What happens if it rains?" with "The swap moves".
    const said = line.replace(/^[-*\s]+/, "").replace(/^if [^,]+, /i, "");
    return `${said[0].toUpperCase()}${said.slice(1)} [${page.n}]`;
  }
  // Nothing about it yet: the app is asked to look it up in the pages, once.
  return blocks.some((b) => b.kind === "note") ? "Your pages don't say." : `<${act}>${JSON.stringify({ look: about.join(" ") })}`;
}

createServer(async (req, res) => {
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
}).listen(PORT, () => console.log(`Listening on ${PORT}`));
