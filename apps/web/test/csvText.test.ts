import { expect, it, vi } from "vitest";

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});

import { csvText } from "../src/database/CsvImport";

const bytes = (...parts: (string | number[])[]) => new Uint8Array(parts.flatMap((part) => (typeof part === "string" ? [...new TextEncoder().encode(part)] : part))).buffer;

it("reads a CSV file in the encoding that it is in", () => {
  expect(csvText(bytes("Empfänger;Betrag\nMühle;12 €"))).toBe("Empfänger;Betrag\nMühle;12 €");
  // With the mark at the beginning, as Excel writes UTF-8.
  expect(csvText(bytes([0xef, 0xbb, 0xbf], "Straße"))).toBe("Straße");
  // As Excel on Windows and many banks write it: one byte for an "ü" or the sign of the euro.
  expect(csvText(bytes("M", [0xfc], "hle;12 ", [0x80]))).toBe("Mühle;12 €");
  expect(csvText(bytes([0xff, 0xfe, 0xfc, 0x00, 0x62, 0x00]))).toBe("üb");
  // UTF-8 with one byte gone wrong stays what it is.
  expect(csvText(bytes("Mühle ", [0xff]))).toBe("Mühle \uFFFD");
});
