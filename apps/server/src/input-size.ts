import { getHeapStatistics } from "node:v8";

/**
 * How much more memory this server has than the smallest one it is made for, with 512 MB, of which Node takes 268 MB: from 1
 * to 8. Limits on what a file may take are for that one, and grow with this.
 */
export const MEMORY_ROOM = Math.min(8, Math.max(1, getHeapStatistics().heap_size_limit / (268 * 1024 * 1024)));

/** Whether a JSON text holds more than `max` lists and objects. Asked before it is parsed: twenty million signs can make seven million. */
export function opensMoreThan(json: string, max: number): boolean {
  let count = 0;
  for (let i = 0; i < json.length; i++) {
    const sign = json.charCodeAt(i);
    if (sign === 0x7b || sign === 0x5b) {
      if (++count > max) return true;
    } else if (sign === 0x22) {
      // A text: up to the quotation mark that ends it, which has no backslash of its own before it.
      for (let slashes = 1; slashes % 2; ) {
        i = json.indexOf('"', i + 1);
        if (i < 0) return false;
        slashes = 0;
        while (json.charCodeAt(i - 1 - slashes) === 0x5c) slashes++;
      }
    }
  }
  return false;
}

/**
 * Whether a parsed JSON value holds more than `max` list entries and object members, at any depth. Stops counting there, so
 * that the answer costs little whatever the value.
 */
export function holdsMoreThan(value: unknown, max: number): boolean {
  let count = 0;
  const pending: unknown[] = [value];
  while (pending.length) {
    const node = pending.pop();
    if (node === null || typeof node !== "object") continue;
    if (Array.isArray(node)) {
      if ((count += node.length) > max) return true;
      for (const child of node) if (child !== null && typeof child === "object") pending.push(child);
    } else {
      for (const key in node) {
        if (++count > max) return true;
        const child = (node as Record<string, unknown>)[key];
        if (child !== null && typeof child === "object") pending.push(child);
      }
    }
  }
  return false;
}
