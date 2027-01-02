import { createServer, type AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { renderMail } from "../src/mail.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let mails: { from: string; to: string; subject: string; text: string; html: string }[];

const SMTP = { provider: "smtp", from: "Whispmind <whispmind@example.com>", smtp: { host: "smtp.example.com", port: 587, security: "starttls", user: "whispmind", password: "s3cret" } };

beforeEach(async () => {
  mails = [];
  app = await makeApp(undefined, {}, { mailSender: async (m) => void mails.push(m) });
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password", locale: "en" });
});

describe("e-mail", () => {
  it("is set by administrators, never shows its secret, and sends a test", async () => {
    expect((await alice.get("/api/admin/mail")).statusCode).toBe(403);
    expect((await boris.get("/api/admin/mail")).json().settings).toBeNull();
    expect((await boris.post("/api/admin/mail/test", {})).statusCode).toBe(400);

    const saved = (await boris.put("/api/admin/mail", SMTP)).json().settings;
    expect(saved).toEqual({ provider: "smtp", from: SMTP.from, smtp: { host: "smtp.example.com", port: 587, security: "starttls", user: "whispmind" }, hasSecret: true });
    expect(JSON.stringify(app.db.$client.prepare("SELECT * FROM mail_settings").all())).not.toContain("s3cret");
    // Saved again without the password: it is kept, for the same server and account only.
    expect((await boris.put("/api/admin/mail", { ...SMTP, smtp: { ...SMTP.smtp, password: undefined } })).json().settings.hasSecret).toBe(true);
    for (const elsewhere of [{ host: "smtp.elsewhere.example" }, { user: "someone-else" }]) {
      const res = await boris.put("/api/admin/mail", { ...SMTP, smtp: { ...SMTP.smtp, ...elsewhere, password: undefined } });
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toBe("invalid_input");
    }
    expect((await boris.get("/api/admin/mail")).json().settings.smtp.host).toBe("smtp.example.com");
    // Resend needs its key.
    expect((await boris.put("/api/admin/mail", { provider: "resend", from: SMTP.from })).statusCode).toBe(400);

    const test = await boris.post("/api/admin/mail/test", {});
    expect(test.json()).toMatchObject({ ok: true, to: "boris@example.com" });
    expect(mails[0]).toMatchObject({ from: SMTP.from, to: "boris@example.com", subject: "Whispmind\u00a0: e-mail de test" });
    expect(mails[0]!.html).toContain("http://localhost:3000");
    expect((await app.inject({ method: "GET", url: "/api/setup" })).json().mail).toBe(true);
  });

  it("e-mails mentions and replies, unless turned off", async () => {
    await boris.put("/api/admin/mail", SMTP);
    const aliceId = await alice.id();
    const ws = await boris.personalWorkspace();
    const page = await boris.createPage(ws, "Budget");
    await boris.put(`/api/pages/${page}/shares`, { userId: aliceId, role: "commenter" });
    await boris.post(`/api/pages/${page}/comments`, { body: `<@${aliceId}> can you check?` });
    await app.mailer.idle();
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: "alice@example.com", subject: "Boris mentioned you in Budget" });
    expect(mails[0]!.text).toContain(`http://localhost:3000/page/${page}?comment=`);

    expect((await alice.get("/api/account/email")).json()).toEqual({ enabled: true, prefs: { reminders: true, mentions: true, replies: true, notifications: true } });
    expect((await alice.put("/api/account/email", { mentions: false })).json().prefs).toEqual({ reminders: true, mentions: false, replies: true, notifications: true });
    await boris.post(`/api/pages/${page}/comments`, { body: `<@${aliceId}> again` });
    await app.mailer.idle();
    expect(mails).toHaveLength(1);
  });

  it("sends invitations to the address given", async () => {
    const res = (await boris.post("/api/admin/invitations", { role: "member", email: "carol@example.com" })).json();
    expect(res.emailed).toBe(false);
    await boris.put("/api/admin/mail", SMTP);
    const sent = (await boris.post("/api/admin/invitations", { role: "member", email: "carol@example.com" })).json();
    expect(sent.emailed).toBe(true);
    expect(mails[0]).toMatchObject({ to: "carol@example.com", subject: "Boris vous invite sur Whispmind" });
    expect(mails[0]!.text).toContain(sent.url);
  });

  it("resets a forgotten password with a link that works once", async () => {
    await boris.put("/api/admin/mail", SMTP);
    const anon = new Client(app);
    expect((await anon.post("/api/auth/forgot", { email: "nobody@example.com" })).json()).toEqual({ ok: true });
    expect(mails).toHaveLength(0);
    await anon.post("/api/auth/forgot", { email: "alice@example.com" });
    expect(mails[0]).toMatchObject({ to: "alice@example.com", subject: "Reset your Whispmind password" });
    const token = /\/reset\/([\w-]+)/.exec(mails[0]!.text)![1]!;
    expect((await anon.get(`/api/auth/reset/${token}`)).json()).toEqual({ email: "alice@example.com" });
    expect((await anon.post("/api/auth/reset", { token, password: "short" })).statusCode).toBe(400);
    expect((await anon.post("/api/auth/reset", { token, password: "a-brand-new-password" })).statusCode).toBe(200);
    // Alice was signed out, and the link is spent.
    expect((await alice.get("/api/auth/me")).statusCode).toBe(401);
    expect((await anon.post("/api/auth/reset", { token, password: "another-password" })).statusCode).toBe(404);
    expect((await anon.post("/api/auth/login", { email: "alice@example.com", password: "a-brand-new-password" })).statusCode).toBe(200);
  });
});

describe("the direction of an e-mail", () => {
  const mail = { to: "alice@example.com", subject: "s", text: "One\n\nTwo", action: { label: "Open", url: "http://localhost:3000" }, footer: "Why" };
  const html = (locale?: string) => renderMail({ ...mail, locale }, "http://localhost:3000", "http://localhost:3000/logo.png").html;

  it("is that of the language it is written in, on every part a mail program may keep", () => {
    const arabic = html("ar");
    expect(arabic).toContain('<html lang="ar" dir="rtl"><body dir="rtl"');
    expect(arabic.match(/<td dir="rtl"/g)).toHaveLength(2);
    // The space between the logo and the name is on the logo's left.
    expect(arabic).toContain("margin-left:8px");
    // A paragraph may begin with a title in another script.
    expect(arabic.match(/<p dir="auto"/g)).toHaveLength(3);
    expect(html("en")).toContain('<html lang="en" dir="ltr">');
    expect(html("en")).toContain("margin-right:8px");
  });

  it("is left out where the language is not known", () => {
    expect(html()).toContain("<!doctype html><html><body style=");
    expect(html()).not.toContain(" dir=");
  });

  it("goes by the language of the person it is sent to", async () => {
    await boris.put("/api/admin/mail", SMTP);
    const page = await boris.createPage(await boris.personalWorkspace(), "Budget");
    const aliceId = await alice.id();
    await boris.put(`/api/pages/${page}/shares`, { userId: aliceId, role: "commenter" });
    await boris.post(`/api/pages/${page}/comments`, { body: `<@${aliceId}> can you check?` });
    await app.mailer.idle();
    expect(mails[0]!.html).toContain('<html lang="en" dir="ltr">');
  });
});

describe("the sender of an e-mail over SMTP", () => {
  // As much of a mail server as one e-mail needs: it keeps the envelope and the message.
  const got = { from: "", to: "", data: "" };
  const server = createServer((socket) => {
    let data = false;
    let rest = "";
    socket.write("220 mail.example.com\r\n");
    socket.on("data", (chunk) => {
      rest += chunk.toString("utf8");
      for (let end = rest.indexOf("\r\n"); end >= 0; end = rest.indexOf("\r\n")) {
        const line = rest.slice(0, end);
        rest = rest.slice(end + 2);
        if (data) {
          if (line === ".") data = false;
          else got.data += `${line}\n`;
          if (!data) socket.write("250 ok\r\n");
        } else if (/^DATA/i.test(line)) {
          data = true;
          socket.write("354 go on\r\n");
        } else {
          if (/^MAIL FROM:/i.test(line)) got.from = line.slice(10);
          if (/^RCPT TO:/i.test(line)) got.to = line.slice(8);
          socket.write(/^QUIT/i.test(line) ? "221 bye\r\n" : "250 ok\r\n");
        }
      }
    });
    socket.on("error", () => {});
  });
  afterEach(() => new Promise<void>((done) => void server.close(() => done())));

  it("is the address, whatever stands in its name", async () => {
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const port = (server.address() as AddressInfo).port;
    const real = await makeApp();
    const admin = await setupAdmin(real);
    for (const [from, shown] of [
      ["Hotel Seaside <desk@example.com>", "From: Hotel Seaside <desk@example.com>"],
      ["Hotel @ Seaside <desk@example.com>", 'From: "Hotel @ Seaside" <desk@example.com>'],
      ["Hotel: Front desk <desk@example.com>", 'From: "Hotel: Front desk" <desk@example.com>'],
      ["desk@example.com", "From: desk@example.com"],
    ] as const) {
      Object.assign(got, { from: "", to: "", data: "" });
      await admin.put("/api/admin/mail", { provider: "smtp", from, smtp: { host: "127.0.0.1", port, security: "none", user: "" } });
      const sent = await admin.post("/api/admin/mail/test", {});
      expect(sent.json()).toMatchObject({ ok: true });
      expect(got.from).toContain("<desk@example.com>");
      expect(got.to).toContain("<boris@example.com>");
      expect(got.data).toContain(`${shown}\n`);
    }
  });
});
