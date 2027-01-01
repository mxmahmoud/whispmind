import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { CURRENCIES, currencySchema, type DatabaseProperty } from "@whispmind/shared";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// The currency that the columns of amounts a person adds start with.

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let db: string;

const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  expect(res.statusCode, res.body).toBe(200);
  return res;
};
const choose = (c: Client, defaultCurrency: unknown) => c.patch("/api/auth/me", { defaultCurrency });
const chosen = async (c: Client) => ok(await c.get("/api/auth/me")).json().user.defaultCurrency as string;
const add = async (c: Client, type: string, config: object = {}): Promise<DatabaseProperty> => ok(await c.post(`/api/databases/${db}/properties`, { name: `P ${Math.random()}`, type, config })).json().property;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  const space = ok(await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id;
  db = ok(await boris.post("/api/databases", { workspaceId: space, parentId: null, title: "Costs" })).json().database.id;
  ok(await boris.put(`/api/pages/${db}/shares`, { userId: await alice.id(), role: "editor" }));
});
afterEach(async () => {
  await app.close();
});

describe("the currency of a person", () => {
  it("is the euro at first, and each one's own", async () => {
    expect([await chosen(boris), await chosen(alice)]).toEqual(["EUR", "EUR"]);
    expect(ok(await choose(alice, "GBP")).json().user.defaultCurrency).toBe("GBP");
    expect([await chosen(boris), await chosen(alice)]).toEqual(["EUR", "GBP"]);
    for (const wrong of ["pounds", "gbp", "", "EURO", 7, null]) expect((await choose(alice, wrong)).statusCode, String(wrong)).toBe(400);
    expect(await chosen(alice)).toBe("GBP");
  });

  it("goes for the columns they add or give that type; one that is asked for wins, and others stay", async () => {
    const before = await add(alice, "currency");
    ok(await choose(alice, "GBP"));
    expect((await add(alice, "currency")).config).toEqual({ currency: "GBP", decimals: 2 });
    expect((await add(boris, "currency")).config).toEqual({ currency: "EUR", decimals: 2 });
    expect((await add(alice, "currency", { currency: "ISK", decimals: 0 })).config).toEqual({ currency: "ISK", decimals: 0 });
    const note = await add(alice, "text");
    expect(ok(await alice.patch(`/api/databases/${db}/properties/${note.id}`, { type: "currency" })).json().property.config).toEqual({ currency: "GBP", decimals: 2 });
    const { properties } = ok(await alice.get(`/api/databases/${db}`)).json().database as { properties: DatabaseProperty[] };
    expect(properties.find((p) => p.id === before.id)!.config.currency).toBe("EUR");
    expect((await alice.post(`/api/databases/${db}/properties`, { name: "Wrong", type: "currency", config: { currency: "pounds" } })).statusCode).toBe(400);
  });
});

it("offers currencies that a column takes, each once", () => {
  expect(new Set(CURRENCIES).size).toBe(27);
  for (const code of CURRENCIES) expect(currencySchema.safeParse(code).success, code).toBe(true);
});
