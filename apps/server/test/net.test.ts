import http from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { AddressNotAllowedError, isPrivateAddress, outboundRequest, PrivateAddressError } from "../src/net.js";

describe("outbound requests", () => {
  it("tell local addresses from the internet, however they are written", () => {
    for (const ip of [
      "127.0.0.1",
      "10.1.2.3",
      "192.168.1.10",
      "172.16.0.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "::1",
      "::",
      "fd00::1",
      "fe80::1",
      "fec0::1",
      "ff02::1",
      // IPv4 addresses inside IPv6 ones: mapped (dotted and hexadecimal), compatible, NAT64, 6to4.
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "::ffff:c0a8:10a",
      "::ffff:0:127.0.0.1",
      "::ffff:0:a00:8",
      "::7f00:1",
      "64:ff9b::7f00:1",
      "64:ff9b:1::808:808",
      "2002:7f00:1::",
      "2002:c0a8:101::1",
      "not an address",
    ]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ["8.8.8.8", "1.1.1.1", "172.32.0.1", "2606:4700:4700::1111", "::ffff:8.8.8.8", "::ffff:808:808", "::ffff:0:8.8.8.8", "64:ff9b::808:808", "2002:808:808::1"]) {
      expect(isPrivateAddress(ip), ip).toBe(false);
    }
  });

  it("refuse the local network, also behind a redirection or a name, unless allowed", async () => {
    const server = http.createServer((req, res) => {
      if (req.url === "/go") return res.writeHead(302, { location: "/there" }).end();
      res.end("hello");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const port = (server.address() as AddressInfo).port;
    try {
      await expect(outboundRequest(`http://127.0.0.1:${port}/`)).rejects.toBeInstanceOf(PrivateAddressError);
      await expect(outboundRequest(`http://[::ffff:7f00:1]:${port}/`)).rejects.toBeInstanceOf(PrivateAddressError);
      // The name is checked as the connection is made.
      await expect(outboundRequest(`http://localhost:${port}/`)).rejects.toBeInstanceOf(PrivateAddressError);
      await expect(outboundRequest("ftp://example.com/")).rejects.toThrow("http or https only");

      const res = await outboundRequest(`http://127.0.0.1:${port}/go`, { allowPrivate: true, maxRedirects: 2, maxBytes: 100 });
      expect(res.ok).toBe(true);
      expect(res.url.pathname).toBe("/there");
      expect(res.body.toString()).toBe("hello");
      // Redirections aren't followed unless asked.
      expect((await outboundRequest(`http://127.0.0.1:${port}/go`, { allowPrivate: true })).status).toBe(302);
    } finally {
      server.close();
    }
  });

  it("check every address of a redirection with the caller's rules, and decide the local network address by address", async () => {
    let origin = "";
    const server = http.createServer((req, res) => {
      if (req.url === "/away") return res.writeHead(302, { location: `${origin.replace("127.0.0.1", "localhost")}/there` }).end();
      if (req.url === "/stay") return res.writeHead(302, { location: "/there" }).end();
      res.end("hello");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const onlyHere = (url: URL) => url.origin === origin;
      // The caller's rule is asked before connecting, for the first address and for each redirection.
      const seen: string[] = [];
      const accept = (url: URL) => (seen.push(url.pathname), url.hostname === "127.0.0.1");
      expect((await outboundRequest(`${origin}/stay`, { allowPrivate: true, maxRedirects: 2, maxBytes: 100, acceptUrl: accept })).body.toString()).toBe("hello");
      expect(seen).toEqual(["/stay", "/there"]);
      await expect(outboundRequest(`${origin}/away`, { allowPrivate: true, maxRedirects: 2, acceptUrl: accept })).rejects.toBeInstanceOf(AddressNotAllowedError);
      await expect(outboundRequest(`http://example.org/`, { acceptUrl: () => false })).rejects.toBeInstanceOf(AddressNotAllowedError);
      // Allowed for one origin only: a redirection elsewhere on the local network is refused.
      expect((await outboundRequest(`${origin}/stay`, { allowPrivate: onlyHere, maxRedirects: 2, maxBytes: 100 })).body.toString()).toBe("hello");
      await expect(outboundRequest(`${origin}/away`, { allowPrivate: onlyHere, maxRedirects: 2 })).rejects.toBeInstanceOf(PrivateAddressError);
    } finally {
      server.close();
    }
  });

  it("count what arrives, and read nothing of a redirection they follow", async () => {
    const server = http.createServer((req, res) => {
      // A redirection whose body never ends.
      if (req.url === "/endless") {
        res.writeHead(302, { location: "/there" });
        return void res.write("x".repeat(1000));
      }
      res.end("hello");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      let received = 0;
      const onReceived = (bytes: number) => void (received += bytes);
      const res = await outboundRequest(`${origin}/endless`, { allowPrivate: true, maxRedirects: 1, maxBytes: 100, timeoutMs: 2000, onReceived });
      expect(res.body.toString()).toBe("hello");
      expect(received).toBe(5);
      // The last redirection allowed is the answer: its body is read, and counted.
      received = 0;
      const last = await outboundRequest(`${origin}/endless`, { allowPrivate: true, maxBytes: 100, timeoutMs: 2000, onReceived });
      expect(last.status).toBe(302);
      expect(last.body.length).toBeGreaterThanOrEqual(100);
      expect(received).toBeGreaterThanOrEqual(last.body.length);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  it("say when the connection breaks off before the whole body, with or without a length", async () => {
    const server = http.createServer((req, res) => {
      if (req.url === "/whole") return res.end("x".repeat(300));
      // 100 bytes of 1000 announced, or of a body sent in chunks, then the connection closes.
      res.writeHead(200, req.url === "/sized" ? { "content-length": "1000" } : {});
      res.write("x".repeat(100), () => res.socket?.destroy());
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      for (const path of ["/sized", "/chunked"]) {
        const res = await outboundRequest(`${origin}${path}`, { allowPrivate: true, maxBytes: 2000, timeoutMs: 2000 });
        expect(res.body.toString()).toBe("x".repeat(100));
        expect(res.interrupted, path).toBe(true);
      }
      // Read to its end, or up to maxBytes, an answer is not interrupted.
      expect((await outboundRequest(`${origin}/whole`, { allowPrivate: true, maxBytes: 2000 })).interrupted).toBeUndefined();
      const capped = await outboundRequest(`${origin}/whole`, { allowPrivate: true, maxBytes: 50 });
      expect(capped.body.length).toBeGreaterThanOrEqual(50);
      expect(capped.interrupted).toBeUndefined();
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  it("keep a connection for the next one where they are told to, and get past one that was closed meanwhile", async () => {
    let connections = 0;
    const told: string[] = [];
    const open = new Set<import("node:net").Socket>();
    const server = http.createServer((req, res) => {
      told.push(`${req.method} ${req.url}`);
      req.resume().on("end", () => res.end("yes"));
    });
    server.on("connection", (socket) => {
      connections++;
      open.add(socket);
      socket.on("close", () => open.delete(socket));
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const { port } = server.address() as AddressInfo;
    const origin = `http://127.0.0.1:${port}`;
    const warned: string[] = [];
    const warn = (e: Error) => void warned.push(e.message);
    process.on("warning", warn);
    const ask = async (path: string, more: object = {}) => {
      const res = await outboundRequest(`${origin}${path}`, { method: "POST", body: "said", allowPrivate: true, maxBytes: 100, reuse: true, ...more });
      if (res.stream) for await (const _ of res.stream) void _;
      // The connection is free once the answer is read.
      await new Promise((r) => setTimeout(r));
      return res.status;
    };
    try {
      for (let i = 0; i < 2; i++) await ask("/new", { reuse: false });
      expect(connections).toBe(2);
      for (let i = 0; i < 15; i++) expect(await ask("/kept", { stream: i % 2 === 1 })).toBe(200);
      expect([connections, warned]).toEqual([3, []]);
      // Closed by the service without a word, just when the next request comes.
      told.length = 0;
      for (const socket of open) socket.pause();
      for (const socket of open) socket.resetAndDestroy();
      expect(await ask("/again")).toBe(200);
      expect([connections, told]).toEqual([4, ["POST /again"]]);
      // A connection to the local network is none for a request that may not go there, whatever the address is called.
      await outboundRequest(`http://localhost:${port}/`, { allowPrivate: true, maxBytes: 100, reuse: true });
      await new Promise((r) => setTimeout(r));
      await expect(outboundRequest(`http://localhost:${port}/`, { maxBytes: 100, reuse: true })).rejects.toBeInstanceOf(PrivateAddressError);
    } finally {
      process.off("warning", warn);
      server.closeAllConnections();
      server.close();
    }
  });

  it("end when they are told to, before the answer, while it is read and as it is handed over", async () => {
    let reached = () => {};
    const closed: string[] = [];
    const server = http.createServer((req, res) => {
      const path = req.url!;
      res.on("close", () => closed.push(path));
      if (path !== "/silent") res.writeHead(200).write("x".repeat(100));
      reached();
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      for (const path of ["/silent", "/read"]) {
        const stop = new AbortController();
        const arrived = new Promise<void>((r) => (reached = r));
        const request = outboundRequest(`${origin}${path}`, { allowPrivate: true, maxBytes: 2000, timeoutMs: 20_000, signal: stop.signal });
        const refused = expect(request, path).rejects.toThrow();
        await arrived;
        // The part of the body that came doesn't make it an answer.
        await new Promise((r) => setTimeout(r, 50));
        stop.abort();
        await refused;
      }
      const stop = new AbortController();
      const res = await outboundRequest(`${origin}/stream`, { allowPrivate: true, stream: true, signal: stop.signal });
      const read = (async () => {
        for await (const chunk of res.stream!) if (chunk.length) stop.abort();
      })();
      await expect(read).rejects.toThrow();
      // Told so before: nothing is sent.
      await expect(outboundRequest(`${origin}/never`, { allowPrivate: true, signal: stop.signal })).rejects.toThrow();
      await new Promise((r) => setTimeout(r, 50));
      expect(closed).toEqual(["/silent", "/read", "/stream"]);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
});
