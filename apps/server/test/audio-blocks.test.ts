import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { isPlayableAudio, nextAudioSpeed } from "@whispmind/shared";
import { attachmentReferences, inlineType, uploadedMimeType } from "../src/attachments.js";
import { writeContent } from "../src/collab.js";
import { attachments } from "../src/db/schema.js";
import { parseHtml } from "../src/html-in.js";
import { parseMarkdown, checkContent, type ImportedFile } from "../src/markdown-in.js";
import { toMarkdown } from "../src/markdown.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";

const ID = "6f1c1f5e-1d2b-4c3a-9e8f-0123456789ab";
const sound: ImportedFile = { url: `/api/attachments/${ID}`, name: "Interview.m4a", size: 2048, mimeType: "audio/mp4" };
const links = {
  page: () => null,
  file: (target: string) => (decodeURIComponent(target).endsWith("Interview.m4a") ? sound : null),
};

describe("audio files", () => {
  it("are recognized by their type, or by their name when the browser gave none", () => {
    for (const type of ["audio/mpeg", "audio/mp4", "audio/x-m4a", "audio/wav", "audio/x-wav", "audio/ogg", "audio/webm", "audio/flac"])
      expect(isPlayableAudio(type, "x"), type).toBe(true);
    expect(isPlayableAudio("application/octet-stream", "memo.M4A")).toBe(true);
    expect(isPlayableAudio("", "memo.wav")).toBe(true);
    expect(isPlayableAudio("audio/midi", "song.mid")).toBe(false);
    expect(isPlayableAudio("application/pdf", "memo.mp3")).toBe(false);
    expect(isPlayableAudio("video/mp4", "clip.mp4")).toBe(false);
  });

  it("go through the speeds and back to normal", () => {
    const seen = [1];
    for (let i = 0; i < 6; i++) seen.push(nextAudioSpeed(seen.at(-1)!));
    expect(seen).toEqual([1, 1.25, 1.5, 1.75, 2, 0.75, 1]);
    expect(nextAudioSpeed(3)).toBe(1);
  });

  it("are kept under a sound's type when uploaded without one", () => {
    expect(uploadedMimeType("application/octet-stream", "memo.m4a")).toBe("audio/mp4");
    expect(uploadedMimeType("", "memo.WAV")).toBe("audio/wav");
    expect(uploadedMimeType("audio/x-m4a", "memo.m4a")).toBe("audio/x-m4a");
    expect(uploadedMimeType("application/octet-stream", "report.bin")).toBe("application/octet-stream");
    expect(uploadedMimeType(undefined, "notes")).toBe("application/octet-stream");
    // An ending that is the name of something every object has is no sound.
    expect(uploadedMimeType("", "notes.constructor")).toBe("application/octet-stream");
  });

  it("are served to be played under every type and name the audio block takes", () => {
    // Every name of a sound's type that gets a player is one the server lets the browser play.
    const types = ["mpeg", "mp3", "mp4", "x-m4a", "m4a", "aac", "x-aac", "ogg", "opus", "wav", "x-wav", "wave", "vnd.wave", "webm", "flac", "x-flac"];
    for (const type of types.map((t) => `audio/${t}`)) {
      expect(isPlayableAudio(type, "x"), type).toBe(true);
      expect(inlineType({ mimeType: type, filename: "x" }), type).toBe(type);
    }
    // A file kept without a type (as sounds were before uploads got one): by the end of its name.
    for (const ext of ["mp3", "m4a", "aac", "oga", "ogg", "opus", "wav", "weba", "FLAC"]) {
      expect(isPlayableAudio("application/octet-stream", `memo.${ext}`), ext).toBe(true);
      expect(inlineType({ mimeType: "application/octet-stream", filename: `memo.${ext}` }), ext).toMatch(/^audio\//);
    }
    // Read as the audio block reads it.
    expect(inlineType({ mimeType: "Audio/WebM; codecs=opus", filename: "x" })).toBe("audio/webm");
    // Anything else is still only downloaded, whatever its name.
    expect(inlineType({ mimeType: "application/octet-stream", filename: "page.html" })).toBeNull();
    expect(inlineType({ mimeType: "text/html", filename: "memo.mp3" })).toBeNull();
    expect(inlineType({ mimeType: "audio/midi", filename: "song.mid" })).toBeNull();
  });
});

describe("audio blocks in imports and exports", () => {
  it("come from a sound linked alone on its line in Markdown, and go back to a link", () => {
    const doc = parseMarkdown("Notes\n\n[Interview](Interview.m4a)\n", { links });
    expect(doc.content).toContainEqual({ type: "audio", attrs: { src: sound.url, name: "Interview.m4a" } });
    const md = toMarkdown(doc, { file: () => "files/Interview.m4a", page: () => null });
    expect(md).toContain("[🎧 Interview.m4a](files/Interview.m4a)");
  });

  it("come from <audio> tags and from the file blocks of an HTML export", () => {
    const tag = parseHtml(`<body><audio controls src="Interview.m4a"></audio></body>`, { links });
    expect(tag.doc.content).toContainEqual({ type: "audio", attrs: { src: sound.url, name: "Interview.m4a" } });
    const figure = parseHtml(`<body><figure id="a1"><div class="source"><a href="Page%20abc/Interview.m4a">Interview.m4a</a></div></figure></body>`, {
      links,
    });
    expect(figure.doc.content).toEqual([{ type: "audio", attrs: { src: sound.url, name: "Interview.m4a" } }]);
  });

  it("come from the audio blocks of other tools, while other formats stay files", async () => {
    const { blocksToDoc } = await import("../src/notion/blocks.js");
    const block = (id: string, type: string, data: Record<string, unknown>) => ({ object: "block", id, type, has_children: false, [type]: data }) as never;
    const types: Record<string, string> = { "memo.m4a": "audio/mp4", "song.mid": "audio/midi" };
    const doc = await blocksToDoc(
      [
        block("a1", "audio", { type: "file", file: { url: "https://files.example/abc/memo.m4a?X-Amz=1" }, name: "memo.m4a", caption: [] }),
        block("a2", "audio", { type: "file", file: { url: "https://files.example/abc/song.mid?X-Amz=1" }, name: "song.mid", caption: [] }),
        block("a3", "audio", { type: "external", external: { url: "https://example.org/podcast.mp3" }, caption: [] }),
      ],
      {
        pageFor: () => null,
        saveFile: async (_url, name) => ({ url: `/api/attachments/${ID}`, name, size: 10, mimeType: types[name] ?? "application/octet-stream" }),
        note: () => {},
      },
    );
    expect(doc.content?.[0]).toEqual({ type: "audio", attrs: { src: `/api/attachments/${ID}`, name: "memo.m4a" } });
    expect(doc.content?.[1]?.type).toBe("fileAttachment");
    expect(doc.content?.[2]?.type).toBe("paragraph");
  });

  it("are accepted in content sent through the API", () => {
    const doc = checkContent({ type: "doc", content: [{ type: "audio", attrs: { src: `/api/attachments/${ID}`, name: "memo.m4a" } }] }, "u1");
    expect(doc.content?.[0]?.type).toBe("audio");
  });
});

describe("serving sounds", () => {
  let app: FastifyInstance;
  let boris: Client;
  let page: string;

  beforeEach(async () => {
    app = await makeApp();
    boris = await setupAdmin(app);
    page = await boris.createPage(await boris.personalWorkspace(), "Interviews");
  });

  async function upload(name: string, type: string) {
    const boundary = "----whispmind";
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`),
      Buffer.alloc(4096, 1),
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const res = await boris.request("POST", `/api/pages/${page}/attachments`, body, { "content-type": `multipart/form-data; boundary=${boundary}` });
    expect(res.statusCode, res.body).toBe(200);
    return res.json().attachment as { id: string; mimeType: string; url: string };
  }

  it("plays .m4a, .wav, .aac and .flac inline, by parts, instead of downloading them", async () => {
    for (const [name, type] of [
      ["memo.m4a", "audio/x-m4a"],
      ["memo.m4a", "audio/mp4"],
      ["memo.m4a", "audio/m4a"],
      ["memo.wav", "audio/wav"],
      ["memo.wav", "audio/x-wav"],
      ["memo.wav", "audio/vnd.wave"],
      ["memo.aac", "audio/x-aac"],
      ["memo.flac", "audio/x-flac"],
    ] as const) {
      const a = await upload(name, type);
      const res = await boris.request("GET", a.url, undefined, { range: "bytes=0-99" });
      expect(res.statusCode, `${name} ${type}`).toBe(206);
      expect(res.headers["content-type"]).toBe(type);
      expect(res.headers["content-disposition"]).toMatch(/^inline/);
      expect(res.headers["content-range"]).toBe("bytes 0-99/4096");
      // Served as data only: nothing in it runs in the app's origin.
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect(res.headers["content-security-policy"]).toContain("sandbox");
    }
  });

  it("keeps a sound sent without a type as a sound", async () => {
    const a = await upload("memo.m4a", "application/octet-stream");
    expect(a.mimeType).toBe("audio/mp4");
    const res = await boris.get(a.url);
    expect(res.headers["content-type"]).toBe("audio/mp4");
    expect(res.headers["content-disposition"]).toMatch(/^inline/);
    // Anything else sent without a type is still only downloaded.
    const other = await upload("page.html", "application/octet-stream");
    expect(other.mimeType).toBe("application/octet-stream");
    expect((await boris.get(other.url)).headers["content-disposition"]).toMatch(/^attachment/);
  });

  it("plays a sound kept without a type before uploads got one, by the end of its name", async () => {
    const a = await upload("memo.flac", "audio/flac");
    const b = await upload("page.html", "text/html");
    for (const x of [a, b]) app.db.update(attachments).set({ mimeType: "application/octet-stream" }).where(eq(attachments.id, x.id)).run();
    const res = await boris.request("GET", a.url, undefined, { range: "bytes=0-9" });
    expect(res.statusCode).toBe(206);
    expect(res.headers["content-type"]).toBe("audio/flac");
    expect(res.headers["content-disposition"]).toMatch(/^inline/);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    // Asked as a download, and any other file kept without a type: downloaded as data.
    const download = await boris.get(`${a.url}?download`);
    expect([download.headers["content-type"], download.headers["content-disposition"]]).toEqual(["application/octet-stream", expect.stringMatching(/^attachment/)]);
    const other = await boris.get(b.url);
    expect([other.headers["content-type"], other.headers["content-disposition"]]).toEqual(["application/octet-stream", expect.stringMatching(/^attachment/)]);
  });

  it("counts an audio block as a use of its file, which can't be deleted while the block shows it", async () => {
    const a = await upload("memo.m4a", "audio/mp4");
    await writeContent(app.collab, app.db, page, { type: "doc", content: [{ type: "audio", attrs: { src: a.url, name: "memo.m4a" } }] }, null);
    expect(attachmentReferences(app.db, a.id).map((p) => p.id)).toEqual([page]);
    const refused = await boris.delete(`/api/pages/${page}/attachments/${a.id}`);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe("attachment_in_use");
    expect((await boris.get(a.url)).statusCode).toBe(200);
  });

  it("plays through a public link of the page", async () => {
    const a = await upload("memo.m4a", "audio/mp4");
    await writeContent(app.collab, app.db, page, { type: "doc", content: [{ type: "audio", attrs: { src: a.url, name: "memo.m4a" } }] }, null);
    const link = await boris.put(`/api/pages/${page}/public-link`, {});
    expect(link.statusCode, link.body).toBe(200);
    const token = link.json().link.token as string;
    const shown = await app.inject({ method: "GET", url: `/api/public/${token}/pages/${page}` });
    expect(shown.statusCode, shown.body).toBe(200);
    // The block's sound is served through the link, not through the address only members reach.
    expect(shown.json().page.content.content[0]).toMatchObject({ type: "audio", attrs: { src: `/api/public/${token}/attachments/${a.id}`, name: "memo.m4a" } });
    const res = await app.inject({ method: "GET", url: `/api/public/${token}/attachments/${a.id}`, headers: { range: "bytes=0-9" } });
    expect(res.statusCode).toBe(206);
    expect(res.headers["content-type"]).toBe("audio/mp4");
  });
});
