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
