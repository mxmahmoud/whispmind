import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import yauzl from "yauzl";
import { authorization, presign, s3SettingsFromEnv } from "../src/s3.js";
import { FolderStore, S3Store, fileStore, moveFiles, uploadsDir } from "../src/files.js";
import { cleanOrphanFiles } from "../src/attachments.js";
import { ADMIN, Client, makeApp, setupAdmin } from "./helpers.js";
import { writeContent } from "../src/collab.js";
import { fakeS3Env, startFakeS3, type FakeS3 } from "./s3-fake.js";

describe("AWS Signature Version 4", () => {
  // The examples of the S3 documentation ("Signature Calculations for the Authorization Header", "Query String").
  const key = { accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", region: "us-east-1" };
  const at = new Date("2013-05-24T00:00:00Z");

  it("signs a request as AWS does", () => {
    const payloadHash = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
    const auth = authorization(key, {
      method: "GET",
      path: "/test.txt",
      query: {},
      headers: { host: "examplebucket.s3.amazonaws.com", range: "bytes=0-9", "x-amz-content-sha256": payloadHash, "x-amz-date": "20130524T000000Z" },
      payloadHash,
      at,
    });
    expect(auth).toBe(
      "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41",
    );
  });

  it("signs a link as AWS does", () => {
    const url = presign(key, new URL("https://examplebucket.s3.amazonaws.com/test.txt"), 86400, at);
    expect(url).toContain("X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404");
  });
});

describe("settings", () => {
  it("keeps files in the data folder unless a bucket is given", () => {
    expect(s3SettingsFromEnv({})).toBeNull();
    expect(() => s3SettingsFromEnv({ FILES_S3_BUCKET: "b" })).toThrow(/FILES_S3_ACCESS_KEY_ID/);
    expect(
      s3SettingsFromEnv({ FILES_S3_BUCKET: "b", FILES_S3_ACCESS_KEY_ID: "k", FILES_S3_SECRET_ACCESS_KEY: "s", FILES_S3_REGION: "eu-west-3" }),
    ).toMatchObject({
      endpoint: "https://s3.eu-west-3.amazonaws.com",
      pathStyle: false,
      prefix: "",
      redirect: false,
    });
    expect(
      s3SettingsFromEnv({
        FILES_S3_BUCKET: "b",
        FILES_S3_ACCESS_KEY_ID: "k",
        FILES_S3_SECRET_ACCESS_KEY: "s",
        FILES_S3_ENDPOINT: "http://minio:9000/",
        FILES_S3_PREFIX: "/whispmind",
        FILES_S3_REDIRECT: "true",
      }),
    ).toMatchObject({ endpoint: "http://minio:9000", region: "us-east-1", pathStyle: true, prefix: "whispmind/", redirect: true });
    expect(() =>
      s3SettingsFromEnv({ FILES_S3_BUCKET: "b", FILES_S3_ACCESS_KEY_ID: "k", FILES_S3_SECRET_ACCESS_KEY: "s", FILES_S3_ENDPOINT: "minio:9000" }),
    ).toThrow(/FILES_S3_ENDPOINT/);
  });
});

let s3: FakeS3;
beforeAll(async () => {
  s3 = await startFakeS3();
});
afterAll(() => s3.close());
afterEach(() => s3.objects.clear());

async function upload(c: Client, pageId: string, name: string, type: string, data: Buffer) {
  const boundary = "----whispmind";
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`),
    data,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const res = await c.request("POST", `/api/pages/${pageId}/attachments`, body, { "content-type": `multipart/form-data; boundary=${boundary}` });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().attachment.id as string;
}

describe("private gallery previews", () => {
  it.each(["folder", "s3"] as const)("serves only current owned raster originals via %s", async (kind) => {
    const app = await makeApp(undefined, kind === "s3" ? fakeS3Env(s3, { FILES_S3_REDIRECT: "true" }) : {});
    try {
      const admin = await setupAdmin(app);
      const workspaceId = await admin.personalWorkspace();
      const db = (await admin.post("/api/databases", { workspaceId, title: "Gallery" })).json().database;
      const prop = (await admin.post(`/api/databases/${db.id}/properties`, { name: "Image", type: "file", config: {} })).json().property;
      const row = (await admin.post(`/api/databases/${db.id}/rows`, { values: {} })).json().row;
      const view = (await admin.post(`/api/databases/${db.id}/views`, { name: "Files", type: "gallery" })).json().view;
      const base = `/api/databases/${db.id}`;
      const cell = `${base}/rows/${row.id}`;
      const viewPath = `${base}/views/${view.id}`;
      const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jS1sAAAAASUVORK5CYII=", "base64");
      const note = await upload(admin, row.id, "note.txt", "text/plain", Buffer.from("not a picture"));
      const image = await upload(admin, row.id, "image.png", "image/png", png);
      const bad = await upload(admin, row.id, "bad.png", "image/png", Buffer.alloc(png.length, 65));
      const set = async (ids: string[]) => {
        const result = await admin.patch(cell, { values: { [prop.id]: ids.map(id => ({ id, name: id + ".file" })) } });
        expect(result.statusCode, result.body).toBe(200);
      };
      expect((await admin.patch(viewPath, { configPatch: { previewPropertyId: prop.id } })).statusCode).toBe(200);
      await set([note, image, bad]);
      const snapshot = async () => {
        const result = await admin.get(base);
        expect(result.statusCode, result.body).toBe(200);
        expect(result.headers["cache-control"]).toContain("no-store");
        return result;
      };
      const revision = (result: Awaited<ReturnType<typeof snapshot>>) => result.json().database.galleryPreviews.views[view.id][row.id];
      const url = (rev: string) => `${viewPath}/rows/${row.id}/preview?revision=${rev}`;
      const first = await snapshot();
      const rev = revision(first);
      expect(rev).toMatch(/^[a-f0-9]{64}$/);
      const fresh = await admin.request("GET", base, undefined, { "if-none-match": String(first.headers.etag) });
      expect(fresh.statusCode).toBe(200);
      expect(revision(fresh)).toBe(rev);
      const result = await admin.request("GET", url(rev), undefined, { range: "bytes=0-3" });
      expect(result.statusCode, result.body).toBe(200);
      expect(result.rawPayload).toEqual(png);
      expect(result.headers["content-type"]).toBe("image/png");
      expect(result.headers["cache-control"]).toBe("private, no-store");
      expect(result.headers.location).toBeUndefined();
      expect(result.headers["x-content-type-options"]).toBe("nosniff");
      expect((await new Client(app).get(url(rev))).statusCode).toBe(404);
      const bearer = (await admin.post("/api/tokens", { name: "Gallery denied", workspaceIds: [workspaceId], readOnly: true, expiresInDays: null })).json().token;
      const denied = await admin.request("GET", url(rev), undefined, { authorization: "Bearer " + bearer });
      expect(denied.statusCode).toBe(403);
      expect(denied.headers["cache-control"]).toContain("no-store");
      expect((await new Client(app).request("GET", base, undefined, { authorization: "Bearer " + bearer })).json().database.galleryPreviews).toBeUndefined();
      await set([bad, image]);
      expect((await admin.get(url(rev))).statusCode).toBe(404);
      expect((await admin.get(url(revision(await snapshot())))).statusCode).toBe(404);
      // Exact bytes, not ASCII decoding: high-bit aliases must not match either GIF version or either WebP marker.
      const gif89 = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
      const gif87 = Buffer.concat([Buffer.from("GIF87a"), gif89.subarray(6)]);
      const webp = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64");
      for (const [mime, bytes, offsets] of [
        ["image/gif", gif87, [0]],
        ["image/gif", gif89, [5]],
        ["image/webp", webp, [0, 8]],
      ] as const) {
        const goodId = await upload(admin, row.id, "valid-raster", mime, bytes);
        await set([goodId]);
        const good = await admin.get(url(revision(await snapshot())));
        expect(good.statusCode).toBe(200);
        expect(good.rawPayload).toEqual(bytes);
        for (const offset of offsets) {
          const invalidBytes = Buffer.from(bytes);
          invalidBytes[offset] = invalidBytes[offset]! | 0x80;
          const badId = await upload(admin, row.id, "invalid-raster", mime, invalidBytes);
          await set([badId, goodId]);
          const rejected = await admin.get(url(revision(await snapshot())));
          expect(rejected.statusCode).toBe(404);
        }
      }
      await set([image]);
      const current = revision(await snapshot());
      await app.extractor.drain();
      const store = fileStore(app.config.dataDir);
      const open = store.open.bind(store);
      let entered!: () => void;
      let release!: () => void;
      const waiting = new Promise<void>(r => { entered = r; });
      const gate = new Promise<void>(r => { release = r; });
      let stream: Awaited<ReturnType<typeof store.open>>;
      const spy = vi.spyOn(store, "open").mockImplementationOnce(async (...args) => {
        stream = await open(...args);
        entered();
        await gate;
        return stream;
      });
      const pending = admin.get(url(current));
      try {
        await waiting;
        await set([]);
      } finally {
        release();
        spy.mockRestore();
      }
      expect((await pending).statusCode).toBe(404);
      expect(stream!.stream.destroyed).toBe(true);
      expect(revision(await snapshot())).toBeUndefined();
      await set([image]);
      const foreign = (await admin.post(base + "/rows", { values: {} })).json().row;
      const foreignImage = await upload(admin, foreign.id, "foreign.png", "image/png", png);
      const invalid = await admin.patch(cell, { values: { [prop.id]: [{ id: foreignImage, name: "foreign.png" }] } });
      expect(invalid.statusCode).toBe(400);
      const publicLink = (await admin.put(`/api/pages/${db.id}/public-link`, { includeSubpages: true })).json().link;
      const publicDb = await admin.get(`/api/public/${publicLink.token}/databases/${db.id}`);
      expect(publicDb.statusCode).toBe(200);
      expect(publicDb.json().database.galleryPreviews).toBeUndefined();

      const host = await admin.createPage(workspaceId, "Linked gallery host");
      await writeContent(app.collab, app.db, host, { type: "doc", content: [{ type: "databaseBlock", attrs: { pageId: db.id, linked: true, linkId: "gallery-block" } }] }, null);
      const linkedPath = base + `?page=${host}&block=gallery-block`;
      const linkedView = (await admin.get(linkedPath)).json().database.views[0];
      expect((await admin.patch(base + "/views/" + linkedView.id, { type: "gallery", configPatch: { previewPropertyId: prop.id } })).statusCode).toBe(200);
      const linked = (await admin.get(linkedPath)).json().database.galleryPreviews.views[linkedView.id][row.id];
      const linkedUrl = base + `/views/${linkedView.id}/rows/${row.id}/preview?revision=${linked}`;
      expect((await admin.get(linkedUrl)).rawPayload).toEqual(png);
      await writeContent(app.collab, app.db, host, { type: "doc", content: [{ type: "paragraph" }] }, null);
      expect((await admin.get(linkedUrl)).statusCode).toBe(404);
      expect((await admin.get(linkedPath)).json().database.galleryPreviews).toBeUndefined();
      expect((await admin.patch(base + "/views/" + linkedView.id, { configPatch: { cardSize: "small" } })).statusCode).toBe(404);

      const last = revision(await snapshot());
      await store.remove(image);
      expect((await admin.get(url(last))).statusCode).toBe(404);
      await store.putBuffer(image, png, "image/png");
      if (kind === "s3") {
        await app.extractor.drain();
        const address = await app.listen({ port: 0, host: "127.0.0.1" });
        // Hold the real signed GET before any S3 headers. No mock implements cancellation.
        let storageResponse: http.ServerResponse | undefined;
        let reached!: () => void;
        const requested = new Promise<void>(resolve => { reached = resolve; });
        let closed!: () => void;
        const storageClosed = new Promise<void>(resolve => { closed = resolve; });
        s3.getOverride = (key, res) => {
          if (key !== image) return false;
          storageResponse = res;
          res.once("close", closed);
          reached();
          return true;
        };
        let openSettled!: () => void;
        const settled = new Promise<void>(resolve => { openSettled = resolve; });
        const observedOpen = vi.spyOn(store, "open").mockImplementationOnce(async (...args) => {
          try { return await open(...args); } finally { openSettled(); }
        });
        const transport = http.get(address + url(last), { headers: { cookie: admin.cookie }, agent: false });
        transport.on("error", () => {});
        const transportClosed = new Promise<void>(resolve => transport.once("close", resolve));
        // Do not wait on the native 30-minute timeout; require the actual upstream socket to close.
        const deadline = <T>(p: Promise<T>) => new Promise<T>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("Delayed gallery operation did not settle")), 3000);
          p.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
        });
        try {
          await deadline(requested);
          expect(storageResponse!.headersSent).toBe(false);
          transport.destroy();
          await Promise.all([deadline(storageClosed), deadline(settled), deadline(transportClosed)]);
          expect(storageResponse!.destroyed).toBe(true);
          expect(storageResponse!.writableEnded).toBe(false);
        } finally {
          transport.destroy();
          storageResponse?.destroy();
          s3.getOverride = undefined;
          observedOpen.mockRestore();
          await deadline(settled);
        }
        // The same server/store remains usable after cancellation.
        expect((await admin.get(url(last))).rawPayload).toEqual(png);

        // Send only four prefix bytes; revoke membership or the session while read(12) is waiting.
        for (const revoke of ["membership", "session"] as const) {
          const reader = revoke === "membership" ? admin : new Client(app);
          if (reader !== admin) expect((await reader.post("/api/auth/login", { email: ADMIN.email, password: ADMIN.password })).statusCode).toBe(200);
          const proof = revision(await reader.get(base));
          let partial: http.ServerResponse | undefined;
          let reading!: () => void;
          const prefixReading = new Promise<void>(resolve => { reading = resolve; });
          s3.getOverride = (key, res, data, headers) => {
            if (key !== image) return false;
            partial = res;
            res.writeHead(200, headers);
            res.write(data.subarray(0, 4));
            return true;
          };
          let prefixStream: Awaited<ReturnType<typeof store.open>>;
          const observedPrefix = vi.spyOn(store, "open").mockImplementationOnce(async (...args) => {
            prefixStream = await open(...args);
            const input = prefixStream!.stream;
            const read = input.read.bind(input);
            // Observe the actual bounded read without changing its behavior or supplying bytes.
            vi.spyOn(input, "read").mockImplementation((size?: number) => {
              const value = read(size);
              if (size === 12 && value === null && input.readableLength === 4) reading();
              return value;
            });
            return prefixStream;
          });
          const prefixRequest = reader.get(url(proof));
          try {
            await deadline(prefixReading);
            expect(partial!.writableEnded).toBe(false);
            if (revoke === "membership") await set([]);
            else expect((await reader.post("/api/auth/logout")).statusCode).toBe(200);
            partial!.end(png.subarray(4));
            const response = await deadline(prefixRequest);
            expect(response.statusCode).toBe(404);
            expect(response.headers["content-type"]).not.toBe("image/png");
            expect(prefixStream!.stream.destroyed).toBe(true);
          } finally {
            partial?.destroy();
            s3.getOverride = undefined;
            observedPrefix.mockRestore();
            await deadline(prefixRequest);
          }
          if (revoke === "membership") await set([image]);
        }
      }
      // A session revoked during asynchronous storage open must never receive original bytes.
      let revokeEntered!: () => void;
      let revokeRelease!: () => void;
      const revoking = new Promise<void>(r => { revokeEntered = r; });
      const revokeGate = new Promise<void>(r => { revokeRelease = r; });
      const revokeSpy = vi.spyOn(store, "open").mockImplementationOnce(async (...args) => {
        stream = await open(...args);
        revokeEntered();
        await revokeGate;
        return stream;
      });
      const revoked = admin.get(url(last));
      try {
        await revoking;
        expect((await admin.post("/api/auth/logout")).statusCode).toBe(200);
      } finally {
        revokeRelease();
        revokeSpy.mockRestore();
      }
      expect((await revoked).statusCode).toBe(404);
      expect(stream!.stream.destroyed).toBe(true);
    } finally {
      await app.close();
    }
  });
});

function unzipNames(buf: Buffer): Promise<string[]> {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(buf, { lazyEntries: true }, (err, zip) => {
      if (err) return reject(err);
      const names: string[] = [];
      zip.on("entry", (e: yauzl.Entry) => {
        names.push(e.fileName);
        zip.readEntry();
      });
      zip.on("end", () => resolve(names));
      zip.readEntry();
    });
  });
}

describe("attached files in a bucket", () => {
  let app: FastifyInstance;
  let boris: Client;
  let page: string;
  beforeEach(async () => {
    app = await makeApp(undefined, fakeS3Env(s3, { FILES_S3_PREFIX: "instance-a" }));
    boris = await setupAdmin(app);
    page = await boris.createPage(await boris.personalWorkspace(), "Devis");
  });

  it("stores uploads in the bucket, not in the data folder, and serves them with byte ranges", async () => {
    const id = await upload(boris, page, "devis.txt", "text/plain", Buffer.from("Devis du couvreur : 4 200 €"));
    expect([...s3.objects.keys()]).toEqual([`instance-a/${id}`]);
    expect(fs.existsSync(path.join(uploadsDir(app.config.dataDir), id))).toBe(false);

    const whole = await boris.get(`/api/attachments/${id}`);
    expect(whole.statusCode).toBe(200);
    expect(whole.body).toBe("Devis du couvreur : 4 200 €");
    expect(whole.headers["content-type"]).toBe("text/plain");
    expect(whole.headers["content-security-policy"]).toContain("sandbox");

    const part = await boris.request("GET", `/api/attachments/${id}`, undefined, { range: "bytes=0-4" });
    expect(part.statusCode).toBe(206);
    expect(part.body).toBe("Devis");
    expect(part.headers["content-range"]).toBe(`bytes 0-4/${Buffer.byteLength("Devis du couvreur : 4 200 €")}`);
    expect((await boris.request("GET", `/api/attachments/${id}`, undefined, { range: "bytes=999-" })).statusCode).toBe(416);

    // Others still can't read it: access is checked by Whispmind before anything is asked of the bucket.
    expect((await new Client(app).get(`/api/attachments/${id}`)).statusCode).toBe(401);
  });

  it("reads the text of files for search through the bucket", async () => {
    const id = await upload(boris, page, "notes.txt", "text/plain", Buffer.from("remplacement du chauffe-eau"));
    await app.extractor.drain();
    const results = (await boris.get(`/api/search?q=${encodeURIComponent("chauffe-eau")}`)).json().results as { file?: { id: string } }[];
    expect(results.some((r) => r.file?.id === id)).toBe(true);
  });

  it("copies files with the page, puts them in exports, and removes them with the page", async () => {
    const id = await upload(boris, page, "plan.png", "image/png", Buffer.from("PNG-bytes"));
    await boris.put(`/api/pages/${page}/content`, { markdown: `![plan](/api/attachments/${id})` });

    const copy = (await boris.post(`/api/pages/${page}/duplicate`)).json();
    expect(s3.objects.size).toBe(2);
    const copyId = [...s3.objects.keys()].map((k) => k.slice("instance-a/".length)).find((k) => k !== id)!;
    expect((await boris.get(`/api/attachments/${copyId}`)).body).toBe("PNG-bytes");
    expect(copy).toBeTruthy();

    const zip = await boris.get(`/api/pages/${page}/export`);
    expect(zip.statusCode).toBe(200);
    expect((await unzipNames(zip.rawPayload)).some((n) => n.endsWith("plan.png"))).toBe(true);

    await boris.delete(`/api/pages/${page}`);
    await boris.delete(`/api/pages/${page}/permanent`);
    // From a bucket, removal runs in the background: wait for it.
    await cleanOrphanFiles(app.db, app.config.dataDir);
    expect([...s3.objects.keys()]).toEqual([`instance-a/${copyId}`]);
  });

  it("stores a file sent by the desktop sync in the bucket, as sent", async () => {
    const ws = await boris.personalWorkspace();
    const id = "6f1c1f5e-1d2b-4c3a-9e8f-0123456789ab";
    const res = await boris.request("PUT", `/api/sync/${ws}/attachments/${id}`, Buffer.from("x"), { "content-type": "application/octet-stream" });
    expect(res.statusCode, res.body).toBe(200);
    // Under a name of its own at first: it gets the attachment's id with the push that adds the attachment.
    expect([...s3.objects.values()].map((o) => o.data.toString())).toEqual(["x"]);
    expect(s3.objects.has(`instance-a/${id}`)).toBe(false);
    const data = { id, pageId: page, filename: "x.txt", mimeType: "text/plain", size: 1, createdBy: null, createdAt: Date.now() };
    const pushed = await boris.post(`/api/sync/${ws}/push`, { peer: "computer-0001", changes: [{ entity: "attachment", id, data }] });
    expect(pushed.json().applied, pushed.body).toBe(1);
    expect([...s3.objects.keys()]).toEqual([`instance-a/${id}`]);
    expect(s3.objects.get(`instance-a/${id}`)!.data.equals(Buffer.from("x"))).toBe(true);
  });

  it("leaves files of other instances sharing the bucket alone", async () => {
    s3.objects.set("instance-b/0b5f6a4e-1111-4222-8333-444455556666", { data: Buffer.from("x"), type: "text/plain", modified: new Date(0) });
    s3.objects.set("instance-a/notes-of-the-admin.txt", { data: Buffer.from("x"), type: "text/plain", modified: new Date(0) });
    await cleanOrphanFiles(app.db, app.config.dataDir);
    expect(s3.objects.size).toBe(2);
  });

  it("leaves the files out of backups and says where they are", async () => {
    await upload(boris, page, "devis.txt", "text/plain", Buffer.from("x"));
    const res = await boris.get("/api/admin/backup");
    expect(res.statusCode).toBe(200);
    const names = await unzipNames(res.rawPayload);
    expect(names).toContain("nootion.db");
    expect(names).toContain("ATTACHED-FILES.txt");
    expect(names.some((n) => n.startsWith("uploads/"))).toBe(false);
    expect((await boris.get("/api/admin/backups/schedule")).json().filesBucket).toMatch(/^s3:\/\/whispmind-files\/instance-a\//);
  });
});

describe("downloads straight from the bucket", () => {
  it("sends the browser to a short-lived signed link, once access is checked", async () => {
    const app = await makeApp(undefined, fakeS3Env(s3, { FILES_S3_REDIRECT: "true" }));
    const boris = await setupAdmin(app);
    const page = await boris.createPage(await boris.personalWorkspace(), "Photos");
    const id = await upload(boris, page, "page <1>.html", "text/html", Buffer.from("<script>alert(1)</script>"));
    expect((await new Client(app).get(`/api/attachments/${id}`)).statusCode).toBe(401);

    const res = await boris.get(`/api/attachments/${id}`);
    expect(res.statusCode).toBe(302);
    const link = new URL(res.headers.location as string);
    expect(link.origin).toBe(s3.url);
    expect(link.searchParams.get("X-Amz-Expires")).toBe("300");
    // HTML is never shown: the bucket is told to send it as a download.
    expect(link.searchParams.get("response-content-type")).toBe("application/octet-stream");
    const file = await fetch(link);
    expect(await file.text()).toBe("<script>alert(1)</script>");
    expect(file.headers.get("content-disposition")).toMatch(/^attachment; filename\*=UTF-8''page%20%3C1%3E.html$/);
  });

  it("leaves the PDFs read in pages to the server: the page's script can't follow the link to the bucket", async () => {
    const app = await makeApp(undefined, fakeS3Env(s3, { FILES_S3_REDIRECT: "true" }));
    const boris = await setupAdmin(app);
    const page = await boris.createPage(await boris.personalWorkspace(), "Bail");
    const pdf = fs.readFileSync(path.join(import.meta.dirname, "fixtures", "rent.pdf"));
    const id = await upload(boris, page, "bail.pdf", "application/pdf", pdf);
    const url = (await boris.get(`/api/attachments/${id}/pdf`)).json().pdf.url as string;
    expect(url).toBe(`/api/attachments/${id}?noredirect`);

    // Downloads still go to the bucket; the PDF reader's address is answered here, whole or by parts.
    expect((await boris.get(`/api/attachments/${id}`)).statusCode).toBe(302);
    const whole = await boris.get(url);
    expect(whole.statusCode).toBe(200);
    expect(whole.headers.location).toBeUndefined();
    expect(whole.rawPayload).toEqual(pdf);
    expect(whole.headers["content-type"]).toBe("application/pdf");
    expect(whole.headers["accept-ranges"]).toBe("bytes");
    const part = await boris.request("GET", url, undefined, { range: "bytes=0-7" });
    expect(part.statusCode).toBe(206);
    expect(part.rawPayload).toEqual(pdf.subarray(0, 8));
    expect(part.headers["content-range"]).toBe(`bytes 0-7/${pdf.length}`);
    // Access is checked all the same.
    expect((await new Client(app).get(url)).statusCode).toBe(401);
  });
});

describe("files in the data folder", () => {
  it("stay inside the folder, whatever id they are asked for", async () => {
    const dataDir = fs.mkdtempSync(path.join(process.env.TMPDIR ?? "/tmp", "whispmind-folder-"));
    const dir = uploadsDir(dataDir);
    const folder = new FolderStore(dir);
    const id = "6f1c3b2a-0000-4000-8000-000000000001";
    expect(folder.path(id)).toBe(path.join(dir, id));
    for (const bad of ["..", "../x", "a/b", "a\\b", ".incoming", ""]) expect(() => folder.path(bad), bad).toThrow(/Not a file id/);
    await expect(folder.putBuffer("../escape", Buffer.from("x"))).rejects.toThrow(/Not a file id/);
    expect(fs.existsSync(path.join(dir, "..", "escape"))).toBe(false);
    expect(fs.readdirSync(dir)).toEqual([]);
    await folder.putBuffer(id, Buffer.from("x"));
    expect(fs.readFileSync(path.join(dir, id), "utf8")).toBe("x");
  });
});

describe("moving files between the data folder and a bucket", () => {
  it("copies everything, skips what is already there, and can remove the source", async () => {
    const dataDir = fs.mkdtempSync(path.join(process.env.TMPDIR ?? "/tmp", "whispmind-move-"));
    const folder = new FolderStore(uploadsDir(dataDir));
    const bucket = new S3Store(s3.settings({ prefix: "moved/" }), path.join(dataDir, "incoming"));
    const ids = ["6f1c3b2a-0000-4000-8000-000000000001", "6f1c3b2a-0000-4000-8000-000000000002", "6f1c3b2a-0000-4000-8000-000000000003"];
    for (const [i, id] of ids.entries()) await folder.putBuffer(id, Buffer.from(`fichier ${i}`.repeat(i * 1000 + 1)));
    fs.writeFileSync(path.join(uploadsDir(dataDir), "half-written.part"), "x");

    let report = await moveFiles(folder, bucket);
    expect(report).toEqual({ copied: 3, skipped: 0, removed: 0, failed: [] });
    expect([...s3.objects.keys()].sort()).toEqual(ids.map((id) => `moved/${id}`));
    expect((await bucket.read(ids[2]!))!.toString()).toBe("fichier 2".repeat(2001));

    // Run again (after an interruption, or for the files added meanwhile): nothing to copy.
    report = await moveFiles(folder, bucket, { removeSource: true });
    expect(report).toEqual({ copied: 0, skipped: 3, removed: 3, failed: [] });
    expect(fs.readdirSync(uploadsDir(dataDir))).toEqual(["half-written.part"]);

    // And back.
    report = await moveFiles(bucket, folder, { removeSource: true });
    expect(report).toEqual({ copied: 3, skipped: 0, removed: 3, failed: [] });
    expect(s3.objects.size).toBe(0);
    expect(fs.readFileSync(path.join(uploadsDir(dataDir), ids[1]!), "utf8")).toBe("fichier 1".repeat(1001));
  });

  it("serves the files moved to the bucket once the server uses it", async () => {
    const plain = await makeApp();
    const boris = await setupAdmin(plain);
    const page = await boris.createPage(await boris.personalWorkspace(), "Archives");
    const id = await upload(boris, page, "a.txt", "text/plain", Buffer.from("archive"));
    expect(fileStore(plain.config.dataDir).kind).toBe("folder");
    await moveFiles(fileStore(plain.config.dataDir), new S3Store(s3.settings(), path.join(plain.config.dataDir, "incoming")), { removeSource: true });

    // The same data folder, started with the bucket's settings.
    const { loadConfig } = await import("../src/config.js");
    const { buildApp } = await import("../src/app.js");
    const config = loadConfig({
      APP_SECRET: "test-secret-0123456789",
      DATA_DIR: plain.config.dataDir,
      DEMO_PAGE: "false",
      UPDATE_CHECK: "false",
      ...fakeS3Env(s3),
    });
    const withBucket = await buildApp({ db: plain.db, config });
    const again = new Client(withBucket);
    again.cookie = boris.cookie;
    expect((await again.get(`/api/attachments/${id}`)).body).toBe("archive");
  });
});
