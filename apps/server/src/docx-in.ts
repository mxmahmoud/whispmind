import yauzl from "yauzl";
import mammoth from "mammoth";
import { MEMORY_ROOM } from "./input-size.js";

/** Bytes of a part of a document (its text, its styles…) that are read once unpacked, at most. */
const MAX_PART_BYTES = 10 * 1024 * 1024 * MEMORY_ROOM;
/** How many elements of a part are read, at most, an attribute being a sixth of one: 160,000 on a server with 512 MB. */
const MAX_ELEMENTS = 160_000 * MEMORY_ROOM;
/**
 * What Word writes at each piece of text and no page of ours has: fonts, sizes, spacing, languages, marks of its spelling
 * check. With the ids of who edited when, it is more than half of an ordinary document, taken out before anything is made of it.
 */
const UNUSED = /<w:(?:rFonts|sz|szCs|lang|spacing|jc|kern|noProof|proofErr|lastRenderedPageBreak)(?:\s[^<>]*)?\/>/g;
/** Who edited when, on the paragraphs and pieces of text themselves. */
const withoutEditIds = (xml: string) => xml.replace(/<w:(?:p|r|tr)\s[^<>]*>/g, (tag) => tag.replace(/\sw:rsid\w*="[^"]*"/g, ""));
/** Files in the document, which is an archive. */
const MAX_FILES = 20_000;

export interface DocxInOptions {
  /** How many elements of a part are read, at most (MAX_ELEMENTS). */
  maxElements?: number;
  /** The largest image taken from the document, in bytes. */
  maxImageBytes: number;
  /** The address that an image of the document gets, or null when it is left out. */
  image: (mimeType: string, data: Buffer) => string | null;
  /** The document is longer than what is read: its end is left out. */
  onCut: () => void;
  /** An image is larger than `maxImageBytes`, and left out. */
  onLargeImage: () => void;
}

class TooLarge extends Error {}

/**
 * The beginning of an XML text, up to `max` elements: the elements that are open where it stops are closed there. The text
 * itself when it has no more and isn't already cut (`cut`).
 */
function firstElements(xml: string, cut: boolean, max: number): string {
  // A name is taken whole or not at all: a very long one without an end would be tried in every length.
  const tags = /<(\/?)([^\s/<>!?]+)(?![^\s/<>!?])([^<>]*)>/g;
  const open: string[] = [];
  let left = max;
  let end = 0;
  for (let m = tags.exec(xml); m; m = tags.exec(xml)) {
    const [, closes, name, rest] = m as unknown as [string, string, string, string];
    if (closes) open.pop();
    else {
      left -= 1 + (rest.match(/=\s*["']/g)?.length ?? 0) / 6;
      if (left < 0) return close(xml.slice(0, m.index), open);
      if (!rest.endsWith("/")) open.push(name);
    }
    end = tags.lastIndex;
  }
  return cut ? close(xml.slice(0, end), open) : xml;
}
const close = (xml: string, open: string[]) => xml + open.reverse().map((name) => `</${name}>`).join("");

/** The archive of a document, as mammoth asks for its files: each is unpacked when it is asked for, and no further than its limit. */
async function openDocx(disk: string, o: DocxInOptions) {
  const zip = await new Promise<yauzl.ZipFile>((resolve, reject) =>
    yauzl.open(disk, { lazyEntries: true, decodeStrings: false, autoClose: false, strictFileNames: false }, (err, z) => (err || !z ? reject(err ?? new Error("zip")) : resolve(z))),
  );
  const files = new Map<string, yauzl.Entry>();
  try {
    await new Promise<void>((resolve, reject) => {
      zip.on("error", reject);
      zip.on("end", resolve);
      zip.on("entry", (entry: yauzl.Entry) => {
        files.set((entry.fileName as unknown as Buffer).toString("utf8"), entry);
        if (files.size > MAX_FILES) reject(new TooLarge("Too many files in the document"));
        else zip.readEntry();
      });
      zip.readEntry();
    });
  } catch (e) {
    zip.close();
    throw e;
  }
  /** The first `max` bytes of a file, and whether it has more. */
  const unpack = (name: string, max: number) =>
    new Promise<{ data: Buffer; more: boolean }>((resolve, reject) => {
      const entry = files.get(name);
      if (!entry) return reject(new Error(`"${name.slice(0, 200)}" is missing in the document`));
      zip.openReadStream(entry, (err, stream) => {
        if (err || !stream) return reject(err ?? new Error("zip"));
        const chunks: Buffer[] = [];
        let size = 0;
        stream.on("error", reject);
        stream.on("end", () => resolve({ data: Buffer.concat(chunks), more: false }));
        stream.on("data", (chunk: Buffer) => {
          chunks.push(chunk);
          if ((size += chunk.length) <= max) return;
          resolve({ data: Buffer.concat(chunks).subarray(0, max), more: true });
          stream.destroy();
        });
      });
    });
  return {
    close: () => zip.close(),
    exists: (name: string) => files.has(name),
    async read(name: string, encoding?: string): Promise<string | Uint8Array> {
      // Only the parts in XML are asked for as text.
      if (encoding && encoding !== "base64") {
        const { data, more } = await unpack(name, MAX_PART_BYTES);
        const xml = withoutEditIds(data.toString("utf8").replace(UNUSED, ""));
        const first = firstElements(xml, more, o.maxElements ?? MAX_ELEMENTS);
        if (first !== xml || more) o.onCut();
        return first;
      }
      const { data, more } = await unpack(name, o.maxImageBytes);
      if (more) throw new TooLarge("Too large an image");
      return encoding ? data.toString("base64") : data;
    },
  };
}

/** A Word document as HTML, with what mammoth says of it. Its beginning, when it is larger than a small server can read. */
export async function docxToHtml(disk: string, o: DocxInOptions): Promise<{ html: string; warnings: string[] }> {
  const file = await openDocx(disk, o);
  try {
    const result = await mammoth.convertToHtml(
      // An archive already open: mammoth takes one (lib/unzip.js), its types don't say so.
      { file } as unknown as { path: string },
      {
        convertImage: mammoth.images.imgElement(async (image) => {
          try {
            return { src: o.image(image.contentType, await image.readAsBuffer()) ?? "" };
          } catch (e) {
            if (!(e instanceof TooLarge)) throw e;
            o.onLargeImage();
            return { src: "" };
          }
        }),
      },
    );
    return { html: result.value, warnings: result.messages.filter((m) => m.type === "warning").map((m) => m.message) };
  } finally {
    file.close();
  }
}
