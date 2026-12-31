import http from "node:http";
import type { AddressInfo } from "node:net";

/**
 * A long spoken conversation, made up, for tests to replay: somebody at a small hotel speaks their notes in the evening, with the page of
 * their notes open. Beside their own things there is a database that a routine fills from the web every morning, which has nothing to do with it.
 * The words are as a browser hears them: without marks, and some of them shared with what the routine brought.
 */
export interface Said {
  says: string;
  /** What the stand-in for the model writes down for it, on the page of the notes; without it, it answers with what it was given to read. */
  notes?: string;
  /** It answers with nothing at all at first, as services do now and then. */
  empty?: true;
  /** Its reply breaks off, as it got too long. */
  cut?: true;
  /** What it answers in place of a note: made of the last message it was given, and the mark that its object stands behind. */
  reply?(given: string, act: string): string;
}

export const PLACES = { notes: "Notizen", tasks: "Aufgaben", news: "Nachrichten" };
/** What the routine brought, for today and the days after. */
export const NEWS = ["Handtücher werden teurer", "Garten im Winter: neue Sorten", "Heizung ohne Gas, ein Vergleich", "Flughafen baut um"];
export const OWN_TASK = "Steuerberater anrufen";

/** They ask what it sees, then speak seven notes. */
export const EVENING: Said[] = [
  { says: "Was kannst du alles sehen" },
  { says: "Gut dann neue Handtücher für Zimmer vier bestellen", notes: "Neue Handtücher für Zimmer 4 bestellen" },
  { says: "Was ich noch notieren wollte das Licht im Flur flackert", notes: "Licht im Flur flackert" },
  { says: "Die Heizung im Frühstücksraum muss entlüftet werden", notes: "Heizung im Frühstücksraum entlüften", empty: true },
  { says: "Ein Kinderbett in Zimmer sieben stellen", notes: "Kinderbett in Zimmer 7 stellen" },
  { says: "Schreib auf dass der Getränkelieferant am Montag kommt", notes: "Getränkelieferant kommt am Montag" },
  { says: "Im Garten fehlt noch Erde für die Kübel", notes: "Erde für die Kübel im Garten" },
  { says: "Und beim Elektriker nach dem Preis fragen", notes: "Elektriker nach dem Preis fragen" },
];
/** A question about tomorrow, which brings the rows of the routine as well, and five short notes right after it. */
export const TOMORROW: Said[] = [
  { says: "Was steht morgen an" },
  { says: "Das Frühstück erst ab acht", notes: "Frühstück erst ab 8" },
  { says: "Neue Glühbirnen kaufen", notes: "Neue Glühbirnen kaufen" },
  { says: "Zimmer drei bleibt frei", notes: "Zimmer 3 bleibt frei" },
  { says: "Und noch Salz für den Weg", notes: "Salz für den Weg" },
  { says: "Der Schlüssel vom Keller fehlt", notes: "Kellerschlüssel fehlt" },
];

/** What a call of the stand-in was given. */
export interface Call {
  /** What was said last. */
  says: string;
  system: string;
  messages: { role: string; content: string }[];
  body: Record<string, unknown>;
}

/** Titles of the rows that a message lists. */
export const rowsIn = (text: string): string[] =>
  text.split("\n").flatMap((line) => {
    const cells = line.split(" | ");
    return /^(?:R\d+|-)$/.test(cells[0] ?? "") && cells.length > 3 ? [cells[2]!] : [];
  });

/** A stand-in for the service of the model: it answers each thing that is said as the script has it. `calls` holds all that it was given. */
export async function standIn(script: readonly Said[]): Promise<{ address: string; calls: Call[]; close(): Promise<void> }> {
  const calls: Call[] = [];
  const answer = ({ says, system, messages }: Call): string => {
    const said = script.find((one) => one.says === says);
    if (!said) return "Dazu weiß ich nichts.";
    const act = /<(act-[0-9a-f]{12})>/.exec(system)?.[1];
    const given = messages.at(-1)!.content;
    if (said.empty && calls.filter((call) => call.says === says).length === 1) return "";
    if (said.reply) return said.reply(given, act!);
    if (said.notes === undefined) return `Ich sehe ${rowsIn(given).join(", ") || "nichts"}.`;
    // The page of the notes, by its title or as the page that is open.
    const ref = [...given.matchAll(/ ref="(\w+)"[^>]* title="([^"]*)"/g)].find((place) => place[2] === PLACES.notes || place[2] === "(the page they have open)")?.[1];
    return `Ich schreibe es auf.\n<${act}>${JSON.stringify({ changes: [{ tool: "append_to_page", arguments: { page: ref, markdown: `- ${said.notes}` }, summary: said.notes }] })}`;
  };
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (piece) => (raw += piece));
    req.on("end", () => {
      const body = JSON.parse(raw) as { messages: { role: string; content: string }[]; input?: string[] };
      if (body.input) {
        res.writeHead(200, { "content-type": "application/json" });
        return void res.end(JSON.stringify({ data: body.input.map((_, index) => ({ index, embedding: [1, 0.5] })) }));
      }
      const [system, ...messages] = body.messages;
      // As the person said it, or as the results of a lookup repeat it.
      const last = messages.at(-1)!.content.split("\n\n").map((part) => part.replace(/^Their question was: /, ""));
      const call: Call = { says: script.find((one) => last.includes(one.says))?.says ?? "", system: system!.content, messages, body: body as unknown as Record<string, unknown> };
      calls.push(call);
      const piece = (content: string, finish: string | null) => `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: finish }] })}\n\n`;
      res.writeHead(200, { "content-type": "text/event-stream" });
      const isCut = script.some((one) => one.says === call.says && one.cut);
      res.end(`${piece(answer(call), null)}${piece("", isCut ? "length" : "stop")}data: [DONE]\n\n`);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    address: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
    calls,
    close: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
