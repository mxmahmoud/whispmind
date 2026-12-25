import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { invitations, users } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { startFakeOidc, type FakeOidc } from "./oidc-fake.js";

// An invitation is worth what its author may still do: whoever lost the right to invite can't come back, or make an
// administrator, with a link made before.

let app: FastifyInstance;
let idp: FakeOidc | undefined;
let boris: Client;
let alice: Client;
let aliceId: string;
let ws: string;

const OUTSIDE = "again@outside.example";
const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  expect(res.statusCode, res.body).toBe(200);
  return res;
};
const tokenOf = (res: { json(): { url: string } }) => res.json().url.split("/invite/")[1]!;
const accept = (token: string, email = OUTSIDE) => new Client(app).post(`/api/invitations/${token}/accept`, { name: "Again", email, password: "some-password-1" });
const roleOf = (email: string) => app.db.select().from(users).where(eq(users.email, email)).get()?.role ?? null;
const inviteGuest = async (by: Client, page: string, email = OUTSIDE) => tokenOf(ok(await by.post(`/api/pages/${page}/guests`, { email, role: "editor" })));
const inviteAccount = async (by: Client, body: object) => tokenOf(ok(await by.post("/api/admin/invitations", body)));
const makeAdmin = async () => ok(await boris.patch(`/api/admin/users/${aliceId}`, { role: "admin" }));
const madeByAlice = () => app.db.select().from(invitations).where(eq(invitations.createdBy, aliceId)).all().filter((i) => !i.usedAt);
const listed = async () => (ok(await boris.get("/api/admin/invitations")).json().invitations as { email: string | null }[]).map((i) => i.email);
const pending = async (page: string) => (ok(await boris.get(`/api/pages/${page}/shares`)).json().pendingGuests as { email: string }[]).map((g) => g.email);

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  aliceId = await alice.id();
  ws = await boris.personalWorkspace();
});
afterEach(async () => {
  await app.close();
  await idp?.close();
  idp = undefined;
});

describe("a guest's invitation", () => {
  it("works only while its author manages the page, and is out of the lists meanwhile", async () => {
    const page = await boris.createPage(ws, "Client file");
    const share = () => boris.put(`/api/pages/${page}/shares`, { userId: aliceId, role: "full" });
    ok(await share());
    const token = await inviteGuest(alice, page);
    expect([await listed(), await pending(page)]).toEqual([[OUTSIDE], [OUTSIDE]]);

    ok(await boris.delete(`/api/pages/${page}/shares/${aliceId}`));
    expect((await new Client(app).get(`/api/invitations/${token}`)).statusCode).toBe(404);
    expect((await accept(token)).statusCode).toBe(404);
    expect([await listed(), await pending(page)]).toEqual([[], []]);

    ok(await share());
    expect(await listed()).toEqual([OUTSIDE]);
    ok(await accept(token));
  });

  it("ends when the group that gave its author the page loses them", async () => {
    const page = await boris.createPage(ws, "Client file");
    const group = ok(await boris.post("/api/admin/groups", { name: "Leads" })).json().group.id as string;
    ok(await boris.put(`/api/admin/groups/${group}/members`, { userId: aliceId }));
    ok(await boris.put(`/api/pages/${page}/group-shares`, { groupId: group, role: "full" }));
    const token = await inviteGuest(alice, page);
    ok(await boris.delete(`/api/admin/groups/${group}/members/${aliceId}`));
    expect((await accept(token)).statusCode).toBe(404);
  });

  it("ends with the space role that gave its author the page", async () => {
    const team = ok(await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    ok(await boris.put(`/api/workspaces/${team}/members`, { userId: aliceId, role: "owner" }));
    const page = await boris.createPage(team, "Plan");
    const token = await inviteGuest(alice, page);
    ok(await boris.delete(`/api/workspaces/${team}/members/${aliceId}`));
    expect((await accept(token)).statusCode).toBe(404);
  });

  it("goes for good when its author's account is disabled", async () => {
    const page = await boris.createPage(ws, "Client file");
    ok(await boris.put(`/api/pages/${page}/shares`, { userId: aliceId, role: "full" }));
    const token = await inviteGuest(alice, page);
    ok(await boris.patch(`/api/admin/users/${aliceId}`, { disabled: true }));
    expect(madeByAlice()).toEqual([]);
    ok(await boris.patch(`/api/admin/users/${aliceId}`, { disabled: false }));
    expect((await accept(token)).statusCode).toBe(404);
  });

  it("still works when a member made it who manages the page through its space", async () => {
    const team = ok(await alice.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    const page = await alice.createPage(team, "Plan");
    ok(await accept(await inviteGuest(alice, page)));
    expect(roleOf(OUTSIDE)).toBe("guest");
  });
});

describe("an account's invitation", () => {
  it("ends when its author is no administrator any more, while their guests' stay", async () => {
    await makeAdmin();
    const token = await inviteAccount(alice, { role: "admin" });
    const member = await inviteAccount(alice, { email: "new@outside.example" });
    const page = await alice.createPage(await alice.personalWorkspace(), "Plan");
    const guest = await inviteGuest(alice, page);
    ok(await boris.patch(`/api/admin/users/${aliceId}`, { role: "member" }));
    expect((await accept(token)).statusCode).toBe(404);
    expect((await accept(member, "new@outside.example")).statusCode).toBe(404);
    expect(roleOf(OUTSIDE)).toBeNull();
    // Gone for good: made an administrator again, she makes new ones.
    expect(madeByAlice().map((i) => i.role)).toEqual(["guest"]);
    await makeAdmin();
    expect((await accept(token)).statusCode).toBe(404);
    ok(await accept(guest));
  });

  it("is refused and not listed also where the author lost the role in another way", async () => {
    await makeAdmin();
    const token = await inviteAccount(alice, { email: OUTSIDE, role: "admin" });
    app.db.update(users).set({ role: "member" }).where(eq(users.id, aliceId)).run();
    expect((await new Client(app).get(`/api/invitations/${token}`)).statusCode).toBe(404);
    expect((await accept(token)).statusCode).toBe(404);
    expect(await listed()).toEqual([]);
  });
});

describe("an invitation whose days are over", () => {
  it("is not in the lists any more", async () => {
    const page = await boris.createPage(ws, "Client file");
    await inviteGuest(boris, page);
    await inviteAccount(boris, { email: "new@outside.example" });
    expect(await listed()).toHaveLength(2);
    app.db.update(invitations).set({ expiresAt: new Date(Date.now() - 1000) }).run();
    expect([await listed(), await pending(page)]).toEqual([[], []]);
  });
});

describe("the other ways in", () => {
  async function scim(path: string, method: "PATCH" | "DELETE", body?: object) {
    const token = ok(await boris.post("/api/admin/sso/scim-token", {})).json().token as string;
    return app.inject({
      method,
      url: `/api/scim/v2${path}`,
      headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/scim+json" } : {}) },
      ...(body ? { payload: JSON.stringify({ schemas: ["urn:ietf:params:scim:api:messages:2.0:PatchOp"], ...body }) } : {}),
    });
  }
  async function signInWith(who: Parameters<FakeOidc["authorize"]>[1], query = "") {
    const start = await app.inject({ method: "GET", url: `/api/auth/sso/start${query}` });
    const state = start.cookies.find((c) => c.name === "whispmind_sso")!;
    const back = idp!.authorize(start.headers.location as string, who);
    await app.inject({ method: "GET", url: `/api/auth/sso/callback?${back}`, headers: { cookie: `whispmind_sso=${state.value}` } });
  }
  const useSso = async () => {
    idp = await startFakeOidc();
    ok(await boris.put("/api/admin/sso", { label: "P", issuer: idp.issuer, clientId: idp.clientId, clientSecret: idp.clientSecret, signup: "invited" }));
  };

  it.each(["PATCH", "DELETE"] as const)("an account that the company's directory disables (%s) leaves no invitation", async (method) => {
    await useSso();
    await makeAdmin();
    const token = await inviteAccount(alice, { role: "admin" });
    const res = await scim(`/Users/${aliceId}`, method, method === "PATCH" ? { Operations: [{ op: "Replace", path: "active", value: false }] } : undefined);
    expect(res.statusCode, res.body).toBe(method === "PATCH" ? 200 : 204);
    expect(madeByAlice()).toEqual([]);
    expect((await accept(token)).statusCode).toBe(404);
  });

  it("single sign-on makes no administrator from the invitation of one who was", async () => {
    await useSso();
    await makeAdmin();
    const token = await inviteAccount(alice, { role: "admin" });
    app.db.update(users).set({ role: "member" }).where(eq(users.id, aliceId)).run();
    await signInWith({ sub: "x", email: OUTSIDE, name: "Again" }, `?invite=${token}`);
    expect(roleOf(OUTSIDE)).toBeNull();
  });

  it("single sign-on takes the first invitation of an address that can be used", async () => {
    await useSso();
    const [first, second] = [await boris.createPage(ws, "Old"), await boris.createPage(ws, "New")];
    await inviteGuest(boris, first, "gina@outside.example");
    await inviteGuest(boris, second, "gina@outside.example");
    ok(await boris.delete(`/api/pages/${first}`));
    await signInWith({ sub: "g", email: "gina@outside.example", name: "Gina" });
    expect(roleOf("gina@outside.example")).toBe("guest");
  });
});
