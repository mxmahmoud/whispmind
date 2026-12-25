// Writes the files that no tool of the image writes as we need them (called by generate.sh):
//   node pack.mjs png  <in.png> <out.png>             a PNG in 8-bit RGBA, the only kind Tauri takes, packed with zopfli
//   node pack.mjs ico  <out.ico> <in.png>...          a Windows icon of these PNGs
//   node pack.mjs icns <out.icns> <type>=<in.png>...  adds these PNGs to a macOS icon that is there already
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import zlib from "node:zlib";

const PNG_START = Buffer.from("89504e470d0a1a0a", "hex");
const pngSize = (png) => png.readUInt32BE(16);

function pngChunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length);
  body.copy(out, 4);
  out.writeUInt32BE(zlib.crc32(body), body.length + 4);
  return out;
}

/** The value PNG expects a byte to be near, by the filter of its row: from the bytes to the left, above, and above left. */
const EXPECTED = [
  () => 0,
  (left) => left,
  (_left, up) => up,
  (left, up) => (left + up) >> 1,
  (left, up, corner) => {
    const [a, b, c] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)];
    return a <= b && a <= c ? left : b <= c ? up : corner;
  },
];

function filtered(pixels, size, filter) {
  const row = size * 4;
  const out = Buffer.alloc((row + 1) * size);
  const at = (x, y) => (x < 0 || y < 0 ? 0 : pixels[y * row + x]);
  for (let y = 0; y < size; y++) {
    out[y * (row + 1)] = filter;
    for (let x = 0; x < row; x++) out[y * (row + 1) + 1 + x] = at(x, y) - EXPECTED[filter](at(x - 4, y), at(x, y - 1), at(x - 4, y - 1));
  }
  return out;
}

function png(input, output) {
  const size = pngSize(fs.readFileSync(input));
  const pixels = execFileSync("convert", [input, "-depth", "8", "rgba:-"], { maxBuffer: 1 << 28 });
  if (pixels.length !== size * size * 4) throw new Error(`${input}: not a square picture`);
  const tries = EXPECTED.map((_, filter) => filtered(pixels, size, filter));
  const sizes = tries.map((data) => zlib.deflateSync(data, { level: 9 }).length);
  const raw = `${output}.raw`;
  fs.writeFileSync(raw, tries[sizes.indexOf(Math.min(...sizes))]);
  const packed = execFileSync("zopfli", ["--zlib", "-c", raw], { maxBuffer: 1 << 28 });
  fs.rmSync(raw);
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 6], 8); // 8 bits, RGBA
  fs.writeFileSync(output, Buffer.concat([PNG_START, pngChunk("IHDR", head), pngChunk("IDAT", packed), pngChunk("IEND", Buffer.alloc(0))]));
}

function ico(output, ...inputs) {
  const pictures = inputs.map((file) => fs.readFileSync(file));
  const head = Buffer.alloc(6 + 16 * pictures.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pictures.length, 4);
  let offset = head.length;
  pictures.forEach((picture, i) => {
    const entry = 6 + 16 * i;
    head[entry] = head[entry + 1] = pngSize(picture) % 256; // 256 is written as 0
    head.writeUInt16LE(1, entry + 4);
    head.writeUInt16LE(32, entry + 6);
    head.writeUInt32LE(picture.length, entry + 8);
    head.writeUInt32LE(offset, entry + 12);
    offset += picture.length;
  });
  fs.writeFileSync(output, Buffer.concat([head, ...pictures]));
}

function icns(output, ...entries) {
  const parts = entries.map((entry) => {
    const [type, file] = entry.split("=");
    const picture = fs.readFileSync(file);
    const head = Buffer.alloc(8);
    head.write(type);
    head.writeUInt32BE(picture.length + 8, 4);
    return Buffer.concat([head, picture]);
  });
  const all = Buffer.concat([fs.readFileSync(output), ...parts]);
  all.writeUInt32BE(all.length, 4);
  fs.writeFileSync(output, all);
}

const [kind, ...args] = process.argv.slice(2);
({ png, ico, icns })[kind](...args);
