import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { builtinPluginsDir } from "../src/plugins.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";

const VAULT = {
  id: "vault",
  name: "Coffre",
  version: "1.0.0",
  server: "server.js",
  settings: [
    { key: "url", label: "Adresse", type: "text" },
    { key: "apiKey", label: "Clé", type: "password", tiedTo: ["url"] },
    {
      key: "mode",
      label: "Mode",
      type: "select",
      default: "a",
      options: [
        { value: "a", label: "A" },
        { value: "b", label: "B" },
      ],
    },
    { key: "modeKey", label: "Clé du mode", type: "password", tiedTo: ["mode"] },
    { key: "note", label: "Note", type: "text" },
    { key: "free", label: "Libre", type: "password" },
  ],
};

let app: FastifyInstance;
let boris: Client;

beforeEach(async () => {
  app = await makeApp((dataDir) => {
    const dir = path.join(dataDir, "plugins", "vault");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(VAULT));
    fs.writeFileSync(
      path.join(dir, "server.js"),
      `export function activate(w) { w.route("GET", "/secrets", () => ({ apiKey: w.settings.apiKey, modeKey: w.settings.modeKey, free: w.settings.free })); }`,
    );
  });
  boris = await setupAdmin(app);
});

afterEach(() => app.close());

/** Saves settings of a plugin; returns what the answer says of them. */
async function save(id: string, values: Record<string, unknown>, enabled = true) {
  const res = await boris.patch(`/api/admin/plugins/${id}`, { enabled, values });
  expect(res.statusCode, res.body).toBe(200);
  const body = res.json() as { plugin: { values: Record<string, unknown> }; dropped: string[] };
  return { values: body.plugin.values, dropped: body.dropped };
}

const isSet = (values: Record<string, unknown>, key: string) => (values[key] as { set: boolean }).set;

describe("secrets tied to their address", () => {
  it("drops a saved secret when a setting it is tied to changes, unless a new one comes with it", async () => {
    let r = await save("vault", { url: "https://a.example", apiKey: "k1", modeKey: "m1", free: "f1" });
    expect(r.dropped).toEqual([]);
    const secrets = async () => (await boris.get("/api/plugins/vault/secrets")).json();
    expect(await secrets()).toEqual({ apiKey: "k1", modeKey: "m1", free: "f1" });

    // Other settings, the same address written again (spaces aside), turning the plugin off and on: kept.
    expect((await save("vault", { note: "x" })).dropped).toEqual([]);
    expect((await save("vault", { url: " https://a.example " })).dropped).toEqual([]);
    expect((await save("vault", {}, false)).dropped).toEqual([]);
    expect((await save("vault", {}, true)).dropped).toEqual([]);
    expect(await secrets()).toEqual({ apiKey: "k1", modeKey: "m1", free: "f1" });

    // Another address: the key typed for the first one is dropped, the others stay.
    r = await save("vault", { url: "https://b.example" });
    expect(r.dropped).toEqual(["apiKey"]);
    expect(isSet(r.values, "apiKey")).toBe(false);
    expect(isSet(r.values, "modeKey")).toBe(true);
    expect(await secrets()).toEqual({ apiKey: null, modeKey: "m1", free: "f1" });

    // A new key in the same save is kept.
    r = await save("vault", { url: "https://c.example", apiKey: "k2" });
    expect(r.dropped).toEqual([]);
    expect((await secrets()).apiKey).toBe("k2");

    // An address emptied is a change too.
    expect((await save("vault", { url: null })).dropped).toEqual(["apiKey"]);

    // A choice compares as plugins see it: its default when unset.
    expect((await save("vault", { mode: "a" })).dropped).toEqual([]);
    expect((await save("vault", { mode: "b" })).dropped).toEqual(["modeKey"]);
    expect(await secrets()).toEqual({ apiKey: null, modeKey: null, free: "f1" });

    // What was dropped is in the activity log.
    const logged = app.db.$client
      .prepare("SELECT details FROM audit_events WHERE action = 'settings.changed' AND target_label = 'plugins:vault' ORDER BY rowid")
      .all() as { details: string }[];
    expect(logged.map((l) => JSON.parse(l.details).dropped ?? null).filter(Boolean)).toEqual([["apiKey"], ["apiKey"], ["modeKey"]]);
  });

  it("drops the AI assistant's keys when their service or address changes", async () => {
    let r = await save("assistant", { provider: "openai", address: "https://llm.example/v1", apiKey: "sk-1" });
    expect(isSet(r.values, "apiKey")).toBe(true);
    r = await save("assistant", { address: "https://other.example/v1" });
    expect(r.dropped).toEqual(["apiKey"]);
    expect((await save("assistant", { provider: "mistral", apiKey: "sk-2" })).dropped).toEqual([]);
    expect((await save("assistant", { model: "mistral-large-latest", dailyLimit: 3 })).dropped).toEqual([]);
    expect((await save("assistant", { provider: "anthropic" })).dropped).toEqual(["apiKey"]);

    await save("assistant", { embeddings: "voyage", embeddingKey: "pa-1" });
    expect((await save("assistant", { embeddingModel: "voyage-4-lite" })).dropped).toEqual([]);
    expect((await save("assistant", { embeddingAddress: "https://proxy.example/v1" })).dropped).toEqual(["embeddingKey"]);
    await save("assistant", { embeddingKey: "pa-2" });
    expect((await save("assistant", { embeddings: "openai" })).dropped).toEqual(["embeddingKey"]);
  });

  it("drops the key of the search by meaning when the model's service or address changes, as it may go there", async () => {
    // The same service and no address of its own: the search by meaning goes to the model's address, with this key.
    let r = await save("assistant", { provider: "openai", embeddings: "openai", embeddingKey: "sk-embed" });
    expect(isSet(r.values, "embeddingKey")).toBe(true);
    r = await save("assistant", { address: "https://llm.other.example/v1" });
    expect(r.dropped).toEqual(["embeddingKey"]);
    expect(isSet(r.values, "embeddingKey")).toBe(false);

    // Anthropic has no address of its own: once the service is OpenAI, the address typed before counts.
    await save("assistant", { provider: "anthropic", embeddingKey: "sk-embed-2" });
    expect((await save("assistant", { model: "claude-opus-5-5" })).dropped).toEqual([]);
    expect((await save("assistant", { provider: "openai" })).dropped).toEqual(["embeddingKey"]);
  });

  it("drops Google Calendar's client secret when the client ID changes", async () => {
    await save("google_calendar", { clientId: "client-a", clientSecret: "secret-a" });
    const r = await save("google_calendar", { clientId: "client-b" });
    expect(r.dropped).toEqual(["clientSecret"]);
    expect((await boris.get("/api/plugins/google_calendar/status")).json().configured).toBe(false);
  });

  it("drops the Azure DevOps token when the organization changes", async () => {
    await save("qa", { adoUrl: "https://dev.azure.com/studio", adoToken: "pat-1" });
    expect((await save("qa", { adoProject: "MSFS" })).dropped).toEqual([]);
    expect((await save("qa", { adoUrl: "https://dev.azure.com/other" })).dropped).toEqual(["adoToken"]);
  });

  it("ties every secret of the bundled plugins to where it goes", () => {
    const root = builtinPluginsDir();
    const tied: Record<string, string[]> = {};
    for (const id of fs.readdirSync(root)) {
      const file = path.join(root, id, "manifest.json");
      if (!fs.existsSync(file)) continue;
      for (const s of JSON.parse(fs.readFileSync(file, "utf8")).settings ?? []) {
        if (s.type === "password") tied[`${id}.${s.key}`] = s.tiedTo ?? [];
      }
    }
    expect(tied).toEqual({
      "assistant.apiKey": ["provider", "address"],
      "assistant.embeddingKey": ["embeddings", "embeddingAddress", "provider", "address"],
      "assistant.voiceKey": ["voiceAddress"],
      "assistant.voiceSpeechKey": ["voiceSpeechAddress"],
      "assistant.webKey": ["webService", "webAddress"],
      "google_calendar.clientSecret": ["clientId"],
      "qa.adoToken": ["adoUrl"],
    });
  });
});
