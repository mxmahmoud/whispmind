import { type McpServer, ProtocolError, ProtocolErrorCode, ResourceNotFoundError, ResourceTemplate } from "@modelcontextprotocol/server";
import { foldText, type SearchResult } from "@whispmind/shared";
import { INVISIBLE } from "./ai-web.js";
import type { Call } from "./mcp.js";

/** How many pages a search gives at once (routes/search.ts). */
const AT_ONCE = 50;
/** How many are offered while somebody types. */
const SUGGESTED = 20;
const NO_WORD = /[^\p{L}\p{M}\p{N}]+/gu;

/**
 * What a page is called within its address: clients look through the addresses, and some show nothing else, so its title stands before its
 * id. Only the id counts when it is read: a page that got another name since is still found.
 */
function label({ id, title }: { id: string; title: string }): string {
  const words = [...title.replace(NO_WORD, "-").replace(/^-/, "")].slice(0, 60).join("").replace(/-$/, "");
  return words ? `${words}-${id}` : id;
}

/** A title as it stands in a client's list, perhaps in a terminal: on one line, without signs that nobody sees or that turn the direction. */
const shown = (title: string) => title.replace(INVISIBLE, "").replace(/\s+/g, " ").trim();

/**
 * Pages to pick in a client, as with @ in Claude Code: those changed last in a list, any other by the words of its title. All of it goes
 * through the search and the reading of the tools (`read`), and so reaches what they reach. Nobody is told of a change. The list has no
 * second part: some clients fetch all parts each time they connect, which would be every title there is.
 */
export function offerPages(server: McpServer, call: Call, read: (pageId: string) => Promise<string>) {
  const search = async (query: Record<string, string>) => (await call<{ results: SearchResult[] }>("GET", `/search?${new URLSearchParams({ limit: String(AT_ONCE), ...query })}`)).results;
  /** Those changed last that have a name to be picked by. */
  const latest = async (kind: "page" | "database", offset = 0) => (await search({ kind, offset: String(offset) })).filter(({ title }) => shown(title));
  server.registerResource(
    "page",
    new ResourceTemplate("whispmind://page/{id}", {
      list: async () => {
        const found = [...(await latest("page")), ...(await latest("page", AT_ONCE)), ...(await latest("database"))];
        return {
          resources: found.map((page) => ({
            uri: `whispmind://page/${encodeURIComponent(label(page))}`,
            name: shown(page.title),
            title: shown(page.title),
            // Said also when there is nothing above it: otherwise each would get the description of the template.
            description: page.path.length ? page.path.map(shown).join(" / ") : undefined,
            annotations: { lastModified: page.updatedAt },
          })),
        };
      },
      complete: {
        id: async (typed) => {
          const words = foldText(typed).split(NO_WORD).filter(Boolean);
          if (!words.length) return (await latest("page")).slice(0, SUGGESTED).map(label);
          // By the title alone, also where the words stand in the text as well, which is all that the search says then.
          const named = ({ title, match }: SearchResult) => match === "title" || words.every((word) => foldText(title).includes(word));
          return (await search({ q: typed.slice(0, 200) })).filter((found) => !found.file && named(found)).slice(0, SUGGESTED).map(label);
        },
      },
    }),
    { title: "Page", description: "A page, database or row, by the id at the end of its address in the app.", mimeType: "text/markdown" },
    async (uri, { id }) => {
      // As it was sent: taken apart first, an address with a broken % would be an error of the server's.
      const pageId = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.exec(String(id))?.[0].toLowerCase();
      if (!pageId) throw new ResourceNotFoundError(uri.href);
      try {
        return { contents: [{ uri: uri.href, mimeType: "text/markdown", text: await read(pageId) }] };
      } catch (err) {
        const { status, message } = err as { status?: number; message: string };
        if (status === undefined) throw err;
        // What isn't there and what is out of reach are one answer.
        throw status === 404 ? new ResourceNotFoundError(uri.href) : new ProtocolError(ProtocolErrorCode.InternalError, message);
      }
    },
  );
}
