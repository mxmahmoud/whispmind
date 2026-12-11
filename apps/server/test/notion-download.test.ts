import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NotionClient } from "../src/notion/api.js";

// A local server standing for Notion's API address, and a second one for "somewhere on the server's network".
let api: http.Server;
let other: http.Server;
let apiUrl: string;
let otherUrl: string;

const listen = (handler: http.RequestListener) =>
  new Promise<[http.Server, string]>((resolve) => {
    const server = http.createServer(handler).listen(0, "127.0.0.1", () => resolve([server, `http://127.0.0.1:${(server.address() as AddressInfo).port}`]));
  });

beforeAll(async () => {
  [other, otherUrl] = await listen((_req, res) => res.end("internal"));
  [api, apiUrl] = await listen((req, res) => {
    if (req.url === "/file.txt") return res.writeHead(200, { "content-type": "text/plain; charset=utf-8" }).end("hello");
    if (req.url === "/big") return res.end("x".repeat(100));
    if (req.url === "/away") return res.writeHead(302, { location: `${otherUrl}/secret` }).end();
    res.writeHead(404).end();
  });
});

afterAll(() => {
  api.close();
  other.close();
});

describe("Notion file downloads", () => {
  const anywhere = () => true;

  it("download from Notion's API address, within the size limit", async () => {
    const client = new NotionClient("token", apiUrl);
    expect(await client.download(`${apiUrl}/file.txt`, 1000, anywhere)).toEqual({ data: Buffer.from("hello"), type: "text/plain" });
    expect(await client.download(`${apiUrl}/big`, 10, anywhere)).toBeNull();
  });

  it("never reach the server's own network otherwise, redirected or not", async () => {
    const client = new NotionClient("token", apiUrl);
    expect(await client.download(`${otherUrl}/secret`, 1000, anywhere)).toBeNull();
    expect(await client.download(`${apiUrl}/away`, 1000, anywhere)).toBeNull();
  });

  it("check every address against the allowed hosts, redirections included", async () => {
    const client = new NotionClient("token", apiUrl);
    const seen: string[] = [];
    const onlyApi = (url: URL) => (seen.push(url.href), url.origin === apiUrl);
    expect(await client.download(`${apiUrl}/away`, 1000, onlyApi)).toBeNull();
    expect(seen).toEqual([`${apiUrl}/away`, `${otherUrl}/secret`]);
  });
});
