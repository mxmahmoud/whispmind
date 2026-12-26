// Stands in for the services a routine asks, so that the clip needs no account and no internet: the AI (a server
// compatible with OpenAI's API) and the web search (as SearXNG) on port 9000, and the pages it finds on port 80.
// The town and its events are made up.
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { LANG, by, t } from "../lib/words.mjs";

const EVENTS = [
  { name: t("Evening concert in the old mill"), kind: t("Concert"), on: "2027-04-16", price: 12, rating: 92, why: t("Ten minutes on foot"), site: "stage" },
  { name: t("Farmers’ market on the square"), kind: t("Market"), on: "2027-04-17", price: 0, rating: 87, why: t("Local cheese"), site: "town" },
  { name: t("Blossom walk along the river"), kind: t("Walk"), on: "2027-04-18", price: 0, rating: 81, why: t("Easy for children"), site: "walks" },
  { name: t("Pottery market by the lake"), kind: t("Market"), on: "2027-04-24", price: 4, rating: 68, why: t("Half an hour by bus"), site: "town" },
];
const SITES = { town: t("What's on in town"), stage: t("Concerts this week"), walks: t("Guided walks nearby") };

// The app reads no web pages on its own network. These stand at an address kept for documentation (RFC 5737), which a
// Docker network can be given and which leads nowhere on the internet.
const own = Object.values(networkInterfaces()).flat().find((a) => a.address.startsWith("203.0.113."));

const LONG = { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" };
const day = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(by({ en: "en-GB", de: "de-DE" }), LONG);
const entry = (e) => `<h2>${e.name}</h2><p>${e.kind}, ${day(e.on)}. ${e.price ? t("Tickets {price} EUR", { price: e.price }) : t("Free entry, 0 EUR")}. ${e.why}.</p>`;
const page = (site) => {
  const entries = EVENTS.filter((e) => e.site === site).map(entry).join("");
  return `<!doctype html><html lang="${LANG}"><title>${SITES[site]}</title><main><h1>${SITES[site]}</h1>${entries}</main>`;
};

/** What the model says to each of the three things a routine asks it: the words to search, the rows, the ratings. */
function answer(text) {
  if (text.includes("You choose what to search the web for"))
    return { queries: Object.values(SITES) };
  if (text.includes("Work out the rows to add to a database"))
    return { rows: EVENTS.map((e) => ({ Name: e.name, [t("Kind")]: e.kind, [t("Date")]: e.on, [t("Price")]: `${e.price} EUR` })) };
  const listed = [...text.matchAll(/^(\d+)\. ([^;\n]+)/gm)].map(([, n, name]) => ({ n: Number(n), known: EVENTS.find((e) => e.name === name) }));
  return { ratings: listed.filter((one) => one.known).map(({ n, known }) => ({ n, rating: known.rating, reason: known.why })) };
}

const json = (res, body) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));

createServer(async (req, res) => {
  let body = "";
  for await (const piece of req) body += piece;
  const { pathname } = new URL(req.url, "http://service");
  if (pathname === "/search") {
    const results = Object.entries(SITES).map(([site, title]) => ({ url: `http://${own.address}/${site}`, title, content: title }));
    return json(res, { results });
  }
  if (!pathname.endsWith("/chat/completions")) return json(res, { data: [] });
  const text = JSON.parse(body).messages.map((m) => m.content).join("\n");
  const chunk = (delta, finish_reason = null) => ({ object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason }] });
  const piece = (...of) => `data: ${JSON.stringify(chunk(...of))}\n\n`;
  res.writeHead(200, { "content-type": "text/event-stream" });
  res.end(`${piece({ role: "assistant", content: JSON.stringify(answer(text)) })}${piece({}, "stop")}data: [DONE]\n\n`);
}).listen(9000);

createServer((req, res) => {
  const site = req.url.slice(1);
  res.writeHead(SITES[site] ? 200 : 404, { "content-type": "text/html; charset=utf-8" }).end(SITES[site] ? page(site) : "");
}).listen(80);
