// Stands in for the services a routine asks, so that the clip needs no account and no internet: the AI (a server
// compatible with OpenAI's API) and the web search (as SearXNG) on port 9000, and the pages it finds on port 80.
// The town and its events are made up.
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";

const EVENTS = [
  { name: "Spring flower market", kind: "Market", on: "2027-04-18", price: 0, rating: 94, why: "Plants, free entry", site: "town" },
  { name: "Jazz in the glasshouse", kind: "Concert", on: "2027-04-24", price: 12, rating: 91, why: "Live music indoors", site: "town" },
  { name: "Botanical drawings", kind: "Museum", on: "2027-04-22", price: 6, rating: 85, why: "Has tours for groups", site: "museums" },
  { name: "A year in the meadow", kind: "Film", on: "2027-04-29", price: 8, rating: 68, why: "But on a weekday", site: "cinema" },
];
const SITES = { town: "What's on this spring", museums: "New in the museums", cinema: "Cinema programme" };

// The app reads no web pages on its own network. These stand at an address kept for documentation (RFC 5737), which a
// Docker network can be given and which leads nowhere on the internet.
const own = Object.values(networkInterfaces()).flat().find((a) => a.address.startsWith("203.0.113."));

const LONG = { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" };
const day = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", LONG);
const entry = (e) => `<h2>${e.name}</h2><p>${e.kind}, ${day(e.on)}. ${e.price ? `Tickets ${e.price} EUR` : "Free entry, 0 EUR"}. ${e.why}.</p>`;
const page = (site) => {
  const entries = EVENTS.filter((e) => e.site === site).map(entry).join("");
  return `<!doctype html><title>${SITES[site]}</title><main><h1>${SITES[site]}</h1>${entries}</main>`;
};

/** What the model says to each of the three things a routine asks it: the words to search, the rows, the ratings. */
function answer(text) {
  if (text.includes("You choose what to search the web for"))
    return { queries: ["concerts and markets this spring", "new in the museums", "cinema programme"] };
  if (text.includes("Work out the rows to add to a database"))
    return { rows: EVENTS.map((e) => ({ Name: e.name, Kind: e.kind, Date: e.on, Price: `${e.price} EUR` })) };
  const listed = [...text.matchAll(/^(\d+)\. ([^;\n]+)/gm)].map(([, n, name]) => ({ n: Number(n), known: EVENTS.find((e) => e.name === name) }));
  return { ratings: listed.filter((one) => one.known).map(({ n, known }) => ({ n, rating: known.rating, reason: known.why })) };
}

const json = (res, body) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));

createServer(async (req, res) => {
  let body = "";
  for await (const piece of req) body += piece;
  const { pathname } = new URL(req.url, "http://service");
  console.log(req.method, req.url);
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
  console.log("page", req.url);
  res.writeHead(SITES[site] ? 200 : 404, { "content-type": "text/html; charset=utf-8" }).end(SITES[site] ? page(site) : "");
}).listen(80);
