import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { users } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// The keyboard shortcuts that a person chose, kept with their account.

let app: FastifyInstance;
let boris: Client;
beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
});
const mine = async (who: Client) => (await who.get("/api/auth/me")).json().user.shortcuts;
const set = (who: Client, shortcuts: unknown) => who.patch("/api/auth/me", { shortcuts });

describe("a person's keyboard shortcuts", () => {
  it("are stored only where they aren't the usual ones, and are each person's own", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    expect(await mine(boris)).toEqual({});
    const res = await set(boris, { search: "Mod+P", sidebar: "Mod+\\", capture: "" });
    expect(res.statusCode).toBe(200);
    expect(res.json().user.shortcuts).toEqual({ search: "Mod+P", capture: "" });
    expect(await mine(boris)).toEqual({ search: "Mod+P", capture: "" });
    expect(app.db.select({ s: users.shortcuts }).from(users).where(eq(users.id, await boris.id())).get()).toEqual({ s: { search: "Mod+P", capture: "" } });
    expect(await mine(alice)).toEqual({});
    // What is left out is the usual one again; another setting leaves them alone.
    await boris.patch("/api/auth/me", { dailyNotes: true });
    expect(await mine(boris)).toEqual({ search: "Mod+P", capture: "" });
    await set(boris, {});
    expect(await mine(boris)).toEqual({});
  });

  it("are refused when they can't be any", async () => {
    await set(boris, { search: "Mod+P" });
    for (const bad of [{ search: "K" }, { search: null }, { search: "Mod+P", print: "Mod+P" }, { search: "x".repeat(60) }, "Mod+P", null]) expect((await set(boris, bad)).statusCode, JSON.stringify(bad)).toBe(400);
    expect(await mine(boris)).toEqual({ search: "Mod+P" });
  });

  it("are the usual ones where a data folder of the original has what can't be one here, and can be changed then", async () => {
    app.db.update(users).set({ shortcuts: { search: "Meta+K", capture: "Mod+P" } }).run();
    expect(await mine(boris)).toEqual({ capture: "Mod+P" });
    expect((await set(boris, { ...(await mine(boris)), sidebar: "F8" })).json().user.shortcuts).toEqual({ sidebar: "F8", capture: "Mod+P" });
  });

  it("aren't changed with a token", async () => {
    const ws = await boris.personalWorkspace();
    const { token } = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null })).json();
    const res = await app.inject({ method: "PATCH", url: "/api/auth/me", headers: { authorization: `Bearer ${token}` }, payload: { shortcuts: { search: "Mod+P" } } });
    expect(res.statusCode).toBe(403);
    expect(await mine(boris)).toEqual({});
  });
});
