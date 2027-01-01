import { createHash, randomUUID } from "node:crypto";
import { CLIENT_CAPABILITIES_META_KEY, createRequestStateCodec, inputRequired, type InputRequiredResult, inputResponse, type ServerContext } from "@modelcontextprotocol/server";
import { listText, type Locale, type MessageKey, tIn } from "@whispmind/shared";
import { INVISIBLE } from "./ai-web.js";
import { canonical } from "./canonical.js";
import { secretKey } from "./secrets.js";

/** How long somebody has to answer. After that, the same is asked anew. */
const ANSWER_WITHIN_S = 10 * 60;
/** The name of the question in what goes to the client and comes back. */
const QUESTION = "sure";

/** Puts a question to the person: returns once they said yes to these very words, and throws until then. */
export type Ask = (question: string) => Promise<void>;

/** Not done yet: the client puts the question to the person, and calls again with the answer. */
export class Asked extends Error {
  constructor(readonly result: InputRequiredResult) {
    super("The person is asked.");
  }
}

/** The person didn't say yes, in words for the agent. */
export class NotAgreed extends Error {}

const SAID_NO = "The person was asked and said no. Nothing was done. Don't try it again or in another way: ask what they want instead.";
const NO_ANSWER = `The person was to be asked first, and nobody answered. Nothing was done. If nobody can answer where this runs, tell them: in Whispmind, under My account › API tokens, "${tIn("en", "tokens.tools.change")}", they can turn on "${tIn("en", "tokens.unattended")}" for this connection.`;

/** Whether the client can show a question that is answered with yes or no. */
function canAsk({ mcpReq }: ServerContext): boolean {
  const can = (mcpReq.envelope as Record<string, unknown> | undefined)?.[CLIENT_CAPABILITIES_META_KEY] as { elicitation?: object } | undefined;
  // One that names no way of asking means the form.
  return !!can?.elicitation && ("form" in can.elicitation || !Object.keys(can.elicitation).length);
}

/**
 * Asks the person, by way of their client, before what can't be undone: an agent may have been talked into it, and says itself that it is
 * confirmed. Only version 2026-07-28 of the protocol has a way that needs no open connection. What was asked travels through the client,
 * signed, and nothing is kept until the answer comes. A yes holds once, within a few minutes, for the same connection, call and words: when
 * a number in them has changed, the person is asked anew. It is a help and no lock, as a client could answer by itself.
 */
export function personAsker(appSecret: string) {
  const codec = createRequestStateCodec<{ id: string; act: string }>({ key: secretKey(appSecret, "whispmind-mcp-ask"), ttlSeconds: ANSWER_WITHIN_S });
  /** The questions that were answered with yes, until they would have run out. */
  const used = new Map<string, number>();
  /** How to ask during this call; nothing where the client can't. Throws when it brings a no: then not even what needs no question is done. */
  return (ctx: ServerContext, tokenId: string, tool: string, args: unknown): Ask | undefined => {
    if (!canAsk(ctx)) return undefined;
    const answer = inputResponse(ctx.mcpReq.inputResponses, QUESTION);
    const yes = answer.kind === "elicit" && answer.action === "accept";
    // A no needs no proof.
    if (answer.kind === "elicit" && !yes) throw new NotAgreed(answer.action === "decline" ? SAID_NO : NO_ANSWER);
    return async (question) => {
      const act = createHash("sha256").update(canonical([tokenId, tool, args, question])).digest("base64url");
      const sent = yes ? ctx.mcpReq.requestState<unknown>() : undefined;
      // What doesn't fit is no answer, and the question comes again: the package would end the call with an error for it.
      const state = typeof sent === "string" ? await codec.verify(sent, ctx).catch(() => null) : null;
      const now = Date.now();
      for (const [id, until] of used) if (until < now) used.delete(id);
      // Looked up and noted without a pause, or two calls at once would both count.
      if (state?.act === act && !used.has(state.id)) {
        used.set(state.id, now + ANSWER_WITHIN_S * 1000);
        return;
      }
      throw new Asked(
        inputRequired({
          inputRequests: { [QUESTION]: inputRequired.elicit({ message: question, requestedSchema: { type: "object", properties: {} } }) },
          requestState: await codec.mint({ id: randomUUID(), act }, ctx),
        }),
      );
    };
  };
}

/** The marks that stand around a name in some language, and those that look like them. */
const QUOTES = /["＂„‚″〝〞〟❝❞\p{Pi}\p{Pf}]/gu;
/** At most so many characters of a name, and so many names, in a question. */
const NAME_MAX = 80;
const NAMES_MAX = 5;

/** The words of a question, in the person's language. Names in it may be from anywhere: whoever gave one must not be able to write the question. */
export function questionWords(locale: Locale) {
  const say = (key: MessageKey, params: Record<string, string | number> = {}) => tIn(locale, key, params);
  /** A name on one line, not too long, without quotation marks and signs that nobody sees or that turn the direction. */
  const inLine = (name: string | null | undefined): string => {
    const signs = [...(name ?? "").replace(INVISIBLE, "").replace(QUOTES, "'").replace(/\s+/g, " ").trim()];
    return signs.length > NAME_MAX ? `${signs.slice(0, NAME_MAX).join("")}…` : signs.join("") || say("common.untitled");
  };
  const several = (names: readonly string[]) => listText([...names.slice(0, NAMES_MAX).map((name) => say("mcp.ask.name", { name: inLine(name) })), ...(names.length > NAMES_MAX ? ["…"] : [])], locale);
  return { say, inLine, several };
}
