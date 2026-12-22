import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@whispmind/shared";

// The app's own questions, drawn: what their buttons are for a finger. What they answer is in confirm.test.ts.

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { askConfirm, askText, showAlert } from "../src/lib/confirm";
import { FakeNode } from "./fakeDom";
import { all, click, does, one, settled, setup, teardown } from "./routineStandIn";

beforeEach(() => {
  setup();
  // A question marks the text it starts with, and takes itself off the page once it is answered.
  Object.assign(FakeNode.prototype, {
    select: () => {},
    remove(this: FakeNode) {
      this.parentNode?.removeChild(this);
    },
  });
});
afterEach(async () => {
  await teardown();
});

describe("the buttons of a question", () => {
  it.each([
    ["a question", () => askConfirm("Delete this routine?", { danger: true }), 2],
    ["a message", () => showAlert("That did not work."), 1],
    ["a line of text", () => askText("Address"), 2],
  ] as [string, () => Promise<unknown>, number][])("are 44 px high on a phone, and as before elsewhere: %s", async (_, ask, count) => {
    let answer: Promise<unknown> | undefined;
    await does(() => void (answer = ask()));
    const buttons = all("button", one("[data-app-dialog]"));
    expect(buttons).toHaveLength(count);
    const row = buttons[0]!.parentNode!.getAttribute("class")!.split(" ");
    expect(row).toContain("max-md:[&_button]:min-h-11");
    // Without the condition it would hold on desktop too.
    expect([...row, ...buttons.flatMap((b) => b.getAttribute("class")!.split(" "))].filter((c) => c.startsWith("min-h") || c.startsWith("h-"))).toEqual([]);
    expect(buttons.at(-1)!.textContent).not.toBe(t("common.cancel"));
    await click(buttons[0]);
    await answer;
    // The next one is drawn once this one has faded out.
    await settled(200);
    expect(all("[data-app-dialog]")).toHaveLength(0);
  });
});
