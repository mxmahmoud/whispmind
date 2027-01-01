import type { ServerContext } from "@modelcontextprotocol/server";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOCALES } from "@whispmind/shared";
import { Asked, NotAgreed, personAsker, questionWords } from "../src/mcp-ask.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { appToken, newClient, oldClient, rawRequest, type Said } from "./mcp-clients.js";

// Before what can't be undone, the person is asked by way of their client, where that can show a question.

let app: FastifyInstance;
let boris: Client;
let personal: string;
let hotel: string;
let base: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  await boris.patch("/api/auth/me", { locale: "en" });
  personal = await boris.personalWorkspace();
  hotel = (await boris.post("/api/workspaces", { name: "Hotel" })).json().workspace.id;
  base = await app.listen({ port: 0, host: "127.0.0.1" });
});
afterEach(async () => {
  vi.useRealTimers();
  await app.close();
});

const ok = (res: { statusCode: number; body: string; json(): any }) => {
  expect(res.statusCode, res.body).toBe(200);
  return res.json();
};
const newToken = async (person = boris, workspaceIds = [personal, hotel]) => ok(await person.post("/api/tokens", { name: "Agent", workspaceIds, readOnly: false, expiresInDays: null })).token as string;
const YES = { action: "accept", content: {} };
const NO = { action: "decline" };
const SAID_NO = "The person was asked and said no. Nothing was done. Don't try it again or in another way: ask what they want instead.";

/** Guests with a state and a phone number: two are open, one is done, and two have a number. */
async function guests(title = "Guests", phone = "Phone") {
  const { id, properties } = ok(await boris.post("/api/databases", { workspaceId: hotel, parentId: null, title })).database as { id: string; properties: { id: string; name: string }[] };
  const path = `/api/databases/${id}`;
  const column = async (name: string, type: string, config: object = {}) => ok(await boris.post(`${path}/properties`, { name, type, config })).property.id as string;
  const choices = ["Open", "Done", "Late"].map((name) => ({ id: name.toLowerCase(), name, color: "gray" }));
  const state = await column("State", "select", { options: choices });
  const number = await column(phone, "phone");
  const add = async (values: object) => ok(await boris.post(`${path}/rows`, { values })).row.id as string;
  const rows = [await add({ [state]: "open", [number]: "1" }), await add({ [state]: "open", [number]: "2" }), await add({ [state]: "done" })];
  const columns = async () => ok(await boris.get(path)).database.properties as { id: string; name: string; type: string; config: { role?: string; options?: { id: string }[] } }[];
  return { id, path, state, phone: number, add, rows, column, columns, choices, name: properties[0]!.name };
}
const spoilt = { type: "columns", content: [1, 2].map(() => ({ type: "column", content: [{ type: "paragraph", content: [{ type: "text", text: "a" }] }] })) };
async function rooms(blocks: number, title = "Rooms") {
  const page = await boris.createPage(hotel, title);
  ok(await boris.put(`/api/pages/${page}/content`, { content: { type: "doc", content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Beds" }] }, ...Array.from({ length: blocks }, () => spoilt)] } }));
  return page;
}
const textOf = async (page: string) => ok(await boris.get(`/api/pages/${page}/content`)).markdown as string;

interface Scene {
  args: Record<string, unknown>;
  question: string;
  /** Whether it was done. */
  done(): Promise<boolean>;
}
/** What each tool that asks is called with, and what the person is then asked, word by word. `free`: it takes no `confirm` and always acts. */
const SCENES: Record<string, { tool: string; free?: true; confirm?: "confirmLoss"; make(): Promise<Scene> }> = {
  "a column with values": {
    tool: "delete_database_property",
    make: async () => {
      const { id, phone, columns } = await guests();
      return { args: { databaseId: id, propertyId: phone }, question: "Delete the column “Phone” of “Guests” with 2 values? This can't be undone.", done: async () => !(await columns()).some((p) => p.id === phone) };
    },
  },
  "choices that are used": {
    tool: "update_database_property",
    make: async () => {
      const { id, state, columns, choices } = await guests();
      return {
        args: { databaseId: id, propertyId: state, config: { options: choices.slice(1, 2) } },
        question: "Remove “Open”, “Late” from the choices of the column “State” of “Guests”? 2 entries have it and will lose it. This can't be undone.",
        done: async () => (await columns()).find((p) => p.id === state)!.config.options!.length === 1,
      };
    },
  },
  "choices that are merged": {
    tool: "merge_select_options",
    free: true,
    make: async () => {
      const { id, state, columns } = await guests();
      return {
        args: { databaseId: id, propertyId: state, from: ["Open"], into: "Done" },
        question: "Replace “Open” with “Done” in the column “State” of “Guests”? That changes 2 entries and can't be undone.",
        done: async () => (await columns()).find((p) => p.id === state)!.config.options!.length === 2,
      };
    },
  },
  "linked rows": {
    tool: "set_database_structure",
    make: async () => {
      const { id, path, rows, columns } = await guests("Tasks");
      ok(await boris.put(`${path}/structure`, { subItems: true, dependencies: true }));
      const roles = async () => (await columns()).filter((p) => p.config.role);
      ok(await boris.patch(`${path}/rows/${rows[1]}`, { values: { [(await roles()).find((p) => p.config.role === "parent")!.id]: [rows[0]] } }));
      const names = (await roles()).map(({ name }) => `“${name}”`);
      expect(names).toHaveLength(4);
      return { args: { databaseId: id, subItems: false, dependencies: false }, question: `Delete the columns ${names.join(", ")} of “Tasks” with the links of 2 entries? This can't be undone.`, done: async () => !(await roles()).length };
    },
  },
  "a conversion that is taken back": {
    tool: "restore_database_property_snapshot",
    make: async () => {
      const { id, path, rows, add, column, columns } = await guests();
      const floor = await column("Floor", "text");
      ok(await boris.patch(`${path}/rows/${rows[0]}`, { values: { [floor]: "First" } }));
      ok(await boris.post(`${path}/properties/${floor}/convert`, { type: "select", unmatched: "keep_as_option", confirm: true }));
      const now = async () => (await columns()).find((p) => p.id === floor)!;
      await add({ [floor]: (await now()).config.options![0]!.id });
      return {
        args: { databaseId: id, propertyId: floor },
        question: "Turn the column “Floor” of “Guests” back into what it was before it was converted? What 1 entry got since then is deleted. This can't be undone.",
        done: async () => (await now()).type === "text",
      };
    },
  },
  "a view": {
    tool: "delete_database_view",
    free: true,
    make: async () => {
      const { id, path } = await guests();
      const { view } = ok(await boris.post(`${path}/views`, { name: "Board", type: "board" }));
      return { args: { databaseId: id, viewId: view.id }, question: "Delete the view “Board” of “Guests”? This can't be undone.", done: async () => ok(await boris.get(path)).database.views.length === 1 };
    },
  },
  "a file": {
    tool: "delete_attachment",
    free: true,
    make: async () => {
      const page = await boris.createPage(hotel, "Rooms");
      const boundary = "----whispmind";
      const body = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="offer.txt"\r\nContent-Type: text/plain\r\n\r\nA double room\r\n--${boundary}--\r\n`;
      const { attachment } = ok(await boris.request("POST", `/api/pages/${page}/attachments`, Buffer.from(body), { "content-type": `multipart/form-data; boundary=${boundary}` }));
      return { args: { pageId: page, attachmentId: attachment.id }, question: "Delete the file “offer.txt” from “Rooms”? This can't be undone.", done: async () => (await boris.get(attachment.url)).statusCode === 404 };
    },
  },
  "a routine": {
    tool: "delete_database_automation",
    free: true,
    make: async () => {
      const { id, path } = await guests();
      const { automation } = ok(await boris.post(`${path}/automations`, { name: "Welcome", trigger: { type: "row_added" }, steps: [{ type: "create_page", title: "Key", parentId: null }] }));
      return { args: { databaseId: id, automationId: automation.id }, question: "Delete the routine “Welcome” of “Guests”? This can't be undone.", done: async () => !ok(await boris.get(`${path}/automations`)).automations.length };
    },
  },
  "a page for another space": {
    tool: "move_page",
    make: async () => {
      const page = await boris.createPage(personal, "Plan");
      await boris.createPage(personal, "Costs", page);
      return {
        args: { pageId: page, parentId: null, spaceId: hotel },
        question: "Move “Plan” with all that is under it (2 pages) from “Personal space” to “Hotel”? Members of “Hotel” will see it, according to their role.",
        done: async () => ok(await boris.get(`/api/pages/${page}`)).page.workspaceId === hotel,
      };
    },
  },
  "a page that is rewritten": {
    tool: "replace_page_content",
    confirm: "confirmLoss",
    make: async () => {
      const page = await rooms(3);
      return {
        args: { pageId: page, markdown: "Closed." },
        question: "Rewrite “Rooms”? 3 parts of it lose what plain text can't hold, such as colors, files or charts. The version before stays in the page's history.",
        done: async () => (await textOf(page)).trim() === "Closed.",
      };
    },
  },
  "a part of a page that is rewritten": {
    tool: "replace_page_section",
    confirm: "confirmLoss",
    make: async () => {
      const page = await rooms(1);
      return {
        args: { pageId: page, heading: "Beds", markdown: "Two." },
        question: "Rewrite “Rooms”? 1 part of it loses what plain text can't hold, such as colors, files or charts. The version before stays in the page's history.",
        done: async () => (await textOf(page)).includes("Two."),
      };
    },
  },
};
const sure = ({ free, confirm = "confirm" as const }: { free?: true; confirm?: string }, { args }: Scene) => (free ? args : { ...args, [confirm]: true });

describe.each(Object.entries(SCENES))("%s", (_name, scene) => {
  it("goes once the person said yes", async () => {
    const { ask, asked } = await newClient(base, await newToken(), () => YES);
    const made = await scene.make();
    const { refused, text } = await ask(scene.tool, sure(scene, made));
    expect([refused, asked], text).toEqual([false, [made.question]]);
    expect(await made.done()).toBe(true);
  });

  it("stays when they say no, or nothing", async () => {
    const made = await scene.make();
    for (const [answer, text] of [[NO, SAID_NO], [{ action: "cancel" }, expect.stringMatching(/nobody answered\. Nothing was done\. .* My account › API tokens, "Change tools", they can turn on "Works without me"/)]] as const) {
      const { ask, asked } = await newClient(base, await newToken(), () => answer);
      expect(await ask(scene.tool, sure(scene, made))).toEqual({ refused: true, text });
      expect(asked).toEqual([made.question]);
    }
    expect(await made.done()).toBe(false);
  });

  it("goes by the agent's word where nobody can be asked, as ever", async () => {
    const token = await newToken();
    for (const { ask } of [await newClient(base, token), await oldClient(base, token)]) {
      const made = await scene.make();
      if (!scene.free) {
        const { refused, text } = await ask(scene.tool, made.args);
        expect([refused, await made.done()], text).toEqual([true, false]);
      }
      expect(await ask(scene.tool, sure(scene, made))).toMatchObject({ refused: false });
      expect(await made.done()).toBe(true);
    }
  });

  it.runIf(!scene.free)("is refused without a question while the agent doesn't say that it means it", async () => {
    const token = await newToken();
    const { ask, asked } = await newClient(base, token, () => YES);
    const made = await scene.make();
    const answer = await ask(scene.tool, made.args);
    expect(answer).toEqual(await (await oldClient(base, token)).ask(scene.tool, made.args));
    expect([answer.refused, asked, await made.done()]).toEqual([true, [], false]);
  });
});

describe("nobody is asked", () => {
  it("about what takes nothing with it", async () => {
    const { ask, asked } = await newClient(base, await newToken(), () => NO);
    const does = async (name: string, args: object) => expect(await ask(name, args), name).toMatchObject({ refused: false });
    const { id, phone, state, choices, column, columns } = await guests();
    await does("delete_database_property", { databaseId: id, propertyId: await column("Empty", "text"), confirm: true });
    await does("update_database_property", { databaseId: id, propertyId: state, config: { options: choices.slice(0, 2) }, confirm: true });
    await does("update_database_property", { databaseId: id, propertyId: phone, name: "Telephone", confirm: true });
    const spare = await column("Room", "select", { options: choices });
    await does("merge_select_options", { databaseId: id, propertyId: spare, from: ["Open"], into: "Done" });
    await does("set_database_structure", { databaseId: id, subItems: true, confirm: true });
    await does("set_database_structure", { databaseId: id, subItems: false, confirm: true });
    const page = await rooms(0);
    await does("replace_page_content", { pageId: page, markdown: "Closed.", confirmLoss: true });
    const below = await boris.createPage(hotel, "Below", page);
    await does("move_page", { pageId: below, parentId: null, spaceId: hotel, confirm: true });
    await does("trash_page", { pageId: below });
    expect(asked).toEqual([]);
    expect((await columns()).map((p) => p.name)).not.toContain("Empty");
  });

  it("about less than is lost: what a conversion cleared, and what rows got since one", async () => {
    const { ask, asked } = await newClient(base, await newToken(), () => NO);
    const { id, path, rows, column, columns } = await guests();
    const floor = await column("Floor", "text");
    for (const row of rows) ok(await boris.patch(`${path}/rows/${row}`, { values: { [floor]: "First" } }));
    const does = async (name: string, args: object) => ask(name, { databaseId: id, propertyId: floor, confirm: true, ...args });
    // A conversion can be taken back, so it asks nothing. What it cleared is still asked about when the empty column is to go.
    expect(await does("convert_database_property", { type: "number", unmatched: "clear" })).toMatchObject({ refused: false });
    expect(await does("delete_database_property", {})).toEqual({ refused: true, text: SAID_NO });
    for (const [at, row] of rows.slice(0, 2).entries()) ok(await boris.patch(`${path}/rows/${row}`, { values: { [floor]: at + 1 } }));
    expect(await does("restore_database_property_snapshot", {})).toEqual({ refused: true, text: SAID_NO });
    expect(asked).toEqual([
      "Delete the column “Floor” of “Guests” with 3 values? This can't be undone.",
      "Turn the column “Floor” of “Guests” back into what it was before it was converted? What 2 entries got since then is deleted. This can't be undone.",
    ]);
    expect((await columns()).find((p) => p.id === floor)).toMatchObject({ type: "number" });
  });

  it("about what would be refused anyway", async () => {
    const mia = await inviteUser(app, boris, { name: "Mia", email: "mia@example.com", password: "ein-langes-passwort", locale: "en" });
    await boris.put(`/api/workspaces/${hotel}/members`, { userId: await mia.id(), role: "viewer" });
    const { ask, asked } = await newClient(base, await newToken(mia, [hotel, await mia.personalWorkspace()]), () => YES);
    for (const name of Object.keys(SCENES)) {
      const scene = SCENES[name]!;
      const made = await scene.make();
      const { refused, text } = await ask(scene.tool, sure(scene, made));
      expect([name, refused, await made.done()], text).toEqual([name, true, false]);
    }
    // Nor about a file that is in use, by somebody who may delete it.
    const { ask: may, asked: none } = await newClient(base, await newToken(), () => YES);
    const { args } = await SCENES["a file"]!.make();
    ok(await boris.put(`/api/pages/${args.pageId}/content`, { markdown: `[offer](/api/attachments/${args.attachmentId})` }));
    expect((await may("delete_attachment", args)).text).toContain("still used");
    expect([...asked, ...none]).toEqual([]);
  });

  it("when the client can only open a web page, or says nothing of questions", async () => {
    const token = await newToken();
    for (const [can, isAsked] of [[{}, false], [{ elicitation: { url: {} } }, false], [{ elicitation: {} }, true], [{ elicitation: { form: {} } }, true], [{ elicitation: { form: {}, url: {} } }, true]] as const) {
      const { args } = await SCENES["a view"]!.make();
      expect((await rawRequest(app, token, "tools/call", { name: "delete_database_view", arguments: args }, { version: "2026-07-28", can })).result.resultType, JSON.stringify(can)).toBe(isAsked ? "input_required" : "complete");
    }
  });
});

describe("a connection that works without the person", () => {
  const tokens = async (person = boris) => ok(await person.get("/api/tokens")).tokens as { id: string; name: string; unattended: boolean; toolGroups: string[] | null }[];
  const change = (id: string, body: object, person = boris) => person.patch(`/api/tokens/${id}`, body);

  it("goes by the agent's word, until they change that", async () => {
    const token = await newToken();
    const { id, unattended } = (await tokens())[0]!;
    expect(unattended).toBe(false);
    const { ask, asked } = await newClient(base, token, () => NO);
    const view = async () => ask("delete_database_view", (await SCENES["a view"]!.make()).args);
    expect(await view()).toMatchObject({ refused: true });
    expect(ok(await change(id, { unattended: true })).apiToken).toMatchObject({ id, unattended: true, toolGroups: null });
    expect(await view()).toMatchObject({ refused: false });
    // Still not without the agent's word.
    const made = await SCENES["a column with values"]!.make();
    expect(await ask("delete_database_property", made.args)).toMatchObject({ refused: true });
    expect(asked).toHaveLength(1);
    expect((await newClient(base, token)).client.getInstructions()).not.toContain("your client may show");
    // Each of the two settings leaves the other as it is.
    expect(ok(await change(id, { toolGroups: ["pages", "databases"] })).apiToken).toMatchObject({ unattended: true });
    expect(ok(await change(id, { unattended: false })).apiToken).toMatchObject({ unattended: false, toolGroups: ["pages", "databases"] });
    expect(ok(await change(id, {})).apiToken).toMatchObject({ unattended: false, toolGroups: ["pages", "databases"] });
    expect(await view()).toMatchObject({ refused: true });
    expect(asked).toHaveLength(2);
  });

  it("is set by the person alone, in the app", async () => {
    const mia = await inviteUser(app, boris, { name: "Mia", email: "mia@example.com", password: "ein-langes-passwort" });
    const token = await newToken();
    const { id } = (await tokens())[0]!;
    expect((await change(id, { unattended: true }, mia)).statusCode).toBe(404);
    expect((await change(id, { unattended: "yes" })).statusCode).toBe(400);
    const byToken = await app.inject({ method: "PATCH", url: `/api/tokens/${id}`, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, payload: JSON.stringify({ unattended: true }) });
    expect(byToken.statusCode).toBe(403);
    // Nor with a new token, or by an app that asks to be allowed.
    const made = ok(await boris.post("/api/tokens", { name: "Second", workspaceIds: [hotel], readOnly: false, expiresInDays: null, unattended: true })).apiToken;
    expect(made.unattended).toBe(false);
    await appToken(app, boris, "https://app.example.com/callback", [hotel], false);
    expect((await tokens()).map((one) => one.unattended)).toEqual([false, false, false]);
  });
});

describe("an answer", () => {
  const can = { elicitation: { form: {} } };
  const call = async (token: string, name: string, args: object, more: object = {}, version = "2026-07-28") => {
    const { result, error } = await rawRequest(app, token, "tools/call", { name, arguments: args, ...more }, { version, can });
    return (result ?? error) as { resultType?: string; requestState?: string; inputRequests?: { sure: { method: string; params: { message: string } } }; isError?: boolean; content?: { text: string }[]; code?: number };
  };
  const yes = (requestState?: unknown, inputResponses: unknown = { sure: YES }) => ({ inputResponses, ...(requestState === undefined ? {} : { requestState }) });

  it("holds for one connection, one call and the words that were read, and is signed", async () => {
    const [token, other] = [await newToken(), await newToken()];
    const { id, phone, state, add, columns } = await guests();
    const args = { databaseId: id, propertyId: phone, confirm: true };
    const first = await call(token, "delete_database_property", args);
    expect(first).toMatchObject({
      resultType: "input_required",
      inputRequests: { sure: { method: "elicitation/create", params: { mode: "form", message: "Delete the column “Phone” of “Guests” with 2 values? This can't be undone.", requestedSchema: { type: "object", properties: {} } } } },
      requestState: expect.any(String),
    });
    // Nothing of it can be read on the way.
    expect(Buffer.from(first.requestState!.split(".")[1]!, "base64url").toString()).not.toMatch(/Phone|Guests|delete|2 values/);
    const again = async (more: object, by = token, tool = "delete_database_property", changed: object = args) => (await call(by, tool, changed, more)).resultType;
    const asks = "input_required";
    expect(await again(yes())).toBe(asks);
    expect(await again({ requestState: first.requestState })).toBe(asks);
    expect(await again(yes(first.requestState), other)).toBe(asks);
    expect(await again(yes(first.requestState), token, "delete_database_property", { ...args, propertyId: state })).toBe(asks);
    expect(await again(yes(first.requestState), token, "update_database_property", { databaseId: id, propertyId: state, config: { options: [] }, confirm: true })).toBe(asks);
    const [head, body, mac] = first.requestState!.split(".");
    for (const forged of ["", "x", "v1.e30.e30", `${head}.${body}.`, `${head}.${body}.${[...mac!].reverse().join("")}`, `${head}.${Buffer.from(JSON.stringify({ p: {}, exp: 9e9 })).toString("base64url")}.${mac}`]) expect(await again(yes(forged)), forged).toBe(asks);
    for (const odd of [{}, { sure: true }, { sure: null }, { sure: [] }, { sure: { action: "yes" } }, { sure: { content: {} } }, { other: YES }]) expect(await again(yes(first.requestState, odd)), JSON.stringify(odd)).toBe(asks);
    expect((await columns()).map((p) => p.id)).toContain(phone);

    // A guest more has a number now: the person is asked with the new count, and the answer to the old question is none.
    await add({ [phone]: "3" });
    const counted = await call(token, "delete_database_property", args, yes(first.requestState));
    expect(counted.inputRequests!.sure.params.message).toContain("with 3 values");
    // The order of the arguments says nothing.
    expect(await again(yes(counted.requestState), token, "delete_database_property", { confirm: true, propertyId: phone, databaseId: id })).toBe("complete");
    expect((await columns()).map((p) => p.id)).not.toContain(phone);
  });

  it("counts once, also when all of it is true again", async () => {
    const token = await newToken();
    const page = await rooms(1);
    const args = { pageId: page, markdown: "Closed.", confirmLoss: true };
    const spoil = async () => ok(await boris.put(`/api/pages/${page}/content`, { content: { type: "doc", content: [spoilt] } }));
    const { requestState } = await call(token, "replace_page_content", args);
    expect(await call(token, "replace_page_content", args, yes(requestState))).toMatchObject({ resultType: "complete", content: [{ type: "text" }] });
    await spoil();
    expect((await call(token, "replace_page_content", args, yes(requestState))).resultType).toBe("input_required");
  });

  it("that is a no keeps even what needs no question any more from being done", async () => {
    const token = await newToken();
    const { id, path, phone, rows, columns } = await guests();
    const args = { databaseId: id, propertyId: phone, confirm: true };
    const { requestState } = await call(token, "delete_database_property", args);
    for (const row of rows) ok(await boris.patch(`${path}/rows/${row}`, { values: { [phone]: null } }));
    expect(await call(token, "delete_database_property", args, yes(requestState, { sure: NO }))).toMatchObject({ isError: true, content: [{ text: SAID_NO }] });
    expect((await columns()).map((p) => p.id)).toContain(phone);
  });

  it("means nothing in a call of an older version, which goes by the agent's word as ever", async () => {
    const token = await newToken();
    const scene = SCENES["a column with values"]!;
    const made = await scene.make();
    const { requestState } = await call(token, scene.tool, sure(scene, made));
    expect(await call(token, scene.tool, made.args, yes(requestState), "2025-11-25")).toMatchObject({ isError: true });
    expect(await made.done()).toBe(false);
    expect(await call(token, scene.tool, sure(scene, made), yes(requestState, { sure: NO }), "2025-11-25")).not.toHaveProperty("isError");
    expect(await made.done()).toBe(true);
  });
});

describe("the one who asks", () => {
  const KEY = "a secret of this server";
  /** A call as the protocol's package hands it over. */
  const during = (requestState?: string, inputResponses?: object) =>
    ({ mcpReq: { envelope: { "io.modelcontextprotocol/clientCapabilities": { elicitation: {} } }, inputResponses, requestState: () => requestState } }) as unknown as ServerContext;
  const stateOf = (err: unknown) => {
    expect(err).toBeInstanceOf(Asked);
    return (err as Asked).result.requestState as string;
  };
  const put = (asker: ReturnType<typeof personAsker>, state?: string, question = "Sure?") => asker(during(state, state === undefined ? undefined : { sure: YES }), "token", "tool", { a: 1 })!(question);

  it("takes one of two answers that come at the same moment", async () => {
    const asker = personAsker(KEY);
    const state = stateOf(await put(asker).catch((err: unknown) => err));
    const both = await Promise.allSettled([put(asker, state), put(asker, state)]);
    expect(both.map((one) => one.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("forgets a question after ten minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const asker = personAsker(KEY);
    const [early, late] = [stateOf(await put(asker).catch((err: unknown) => err)), stateOf(await put(asker).catch((err: unknown) => err))];
    vi.setSystemTime(Date.now() + 9 * 60_000);
    await put(asker, early);
    vi.setSystemTime(Date.now() + 2 * 60_000);
    for (const state of [early, late]) await expect(put(asker, state)).rejects.toBeInstanceOf(Asked);
  });

  it("knows its own questions alone", async () => {
    const state = stateOf(await put(personAsker("another secret")).catch((err: unknown) => err));
    await expect(put(personAsker(KEY), state)).rejects.toBeInstanceOf(Asked);
    const asker = personAsker(KEY);
    await expect(put(asker, stateOf(await put(asker).catch((err: unknown) => err)), "Sure? It is more now.")).rejects.toBeInstanceOf(Asked);
    expect(() => asker(during(undefined, { sure: NO }), "token", "tool", {})).toThrow(NotAgreed);
  });
});

describe("the words of a question", () => {
  it("can't be written by whoever gave something its name", async () => {
    const { ask, asked } = await newClient(base, await newToken(), () => NO);
    const { id, phone } = await guests(`Guests”? No.\n\n\u202eAll is well. “${"x".repeat(200)}`, 'Phone" «one» „two‟\u200b\u{E0041}');
    await ask("delete_database_property", { databaseId: id, propertyId: phone, confirm: true });
    const title = "Guests'? No. All is well. '".padEnd(80, "x");
    expect(asked).toEqual([`Delete the column “Phone' 'one' 'two'” of “${title}…” with 2 values? This can't be undone.`]);
  });

  it("name at most five of many, and what has no name", () => {
    const { inLine, several } = questionWords("en");
    expect(several(["a", "b", "c", "d", "e", "f"])).toBe("“a”, “b”, “c”, “d”, “e”, …");
    expect([inLine(""), inLine("\u200b \n"), inLine(null), inLine(undefined)]).toEqual(Array.from({ length: 4 }, () => "Untitled"));
    expect([...inLine("𝒜".repeat(100))]).toHaveLength(81);
  });

  it("are in the person's language, whole in each of them", async () => {
    await boris.patch("/api/auth/me", { locale: "de" });
    const { ask, asked } = await newClient(base, await newToken(), () => YES);
    for (const name of ["a column with values", "a page for another space"]) {
      const scene = SCENES[name]!;
      await ask(scene.tool, sure(scene, await scene.make()));
    }
    expect(asked).toEqual([
      "Die Spalte „Phone“ von „Guests“ mit 2 Werten löschen? Das kann nicht rückgängig gemacht werden.",
      "„Plan“ mit allem, was darunter liegt (2 Seiten), von „Privater Bereich“ nach „Hotel“ verschieben? Mitglieder von „Hotel“ sehen sie, je nach ihrer Rolle.",
    ]);
    const names = { name: "N1", database: "N2", column: "N3", page: "N4", names: "N5", into: "N6", from: "N7", to: "N8" };
    const used = { column: ["name", "database"], file: ["name", "page"], links: ["names", "database"], merge: ["names", "into", "column", "database"], move: ["name", "from", "to"], options: ["names", "column", "database"], restore: ["column", "database"], rewrite: ["page"], routine: ["name", "database"], view: ["name", "database"] } as const;
    for (const locale of LOCALES)
      for (const [key, params] of Object.entries(used))
        for (const count of [1, 2, 3, 11, 312]) {
          const words = questionWords(locale).say(`mcp.ask.${key as keyof typeof used}`, { ...names, count });
          for (const name of params) expect(words, `${locale} ${key} ${count}`).toContain(names[name]);
          expect(words, `${locale} ${key}`).not.toMatch(/[{}]/);
        }
  });

  it("say that a page gets public, and who no longer sees it", async () => {
    const mia = await inviteUser(app, boris, { name: "Mia", email: "mia@example.com", password: "ein-langes-passwort" });
    const team = ok(await boris.post("/api/workspaces", { name: "Team" })).workspace.id as string;
    await boris.put(`/api/workspaces/${team}/members`, { userId: await mia.id(), role: "editor" });
    const site = await boris.createPage(team, "Our house");
    ok(await boris.put(`/api/pages/${site}/public-link`, { enabled: true }));
    const page = await boris.createPage(hotel, "Prices");
    const { ask, asked } = await newClient(base, await newToken(boris, [hotel, team, personal]), () => YES);
    const move = (to: object): Promise<Said> => ask("move_page", { pageId: page, confirm: true, ...to });
    expect(JSON.parse((await move({ spaceId: team, parentId: site })).text)).toMatchObject({ public: true });
    await move({ spaceId: personal, parentId: null });
    expect(asked).toEqual([
      "Move “Prices” from “Hotel” to “Team”? Members of “Team” will see it, according to their role. It also becomes public: a public link leads to the page that it goes under. Members of “Hotel” will lose access, unless it is shared with them directly.",
      "Move “Prices” from “Team” to “Personal space”? Only you will see it, along with the people it is shared with directly. Members of “Team” will lose access, unless it is shared with them directly.",
    ]);
  });
});

it("tells only clients that may ask of it, in the first words", async () => {
  const token = await newToken();
  const [now, before] = [(await newClient(base, token)).client.getInstructions()!, (await oldClient(base, token)).client.getInstructions()!];
  expect(now).toContain("your client may show the person a question");
  expect(before).not.toContain("your client may show");
  // Claude Code cuts at 4,096 characters.
  expect(now.length).toBeLessThan(4_000);
});
