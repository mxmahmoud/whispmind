import { describe, expect, it, vi } from "vitest";
import { setLocaleResolver } from "@whispmind/shared";

vi.hoisted(() => {
  // The interface language is set on the page as it loads.
  (globalThis as Record<string, unknown>).document = { querySelector: () => null, documentElement: {} };
});

import { connectionText } from "../src/lib/liveDocument";

// The line above a page says what is true of its connection and of what was typed, and nothing when all is well.

setLocaleResolver(() => "en");

const well = { connection: "open", synced: true, hasLocal: true, kept: true, canEdit: true, slowSave: false, notTaken: false } as const;
const KEPT = "Offline: changes are kept on this device";
const NOT_KEPT = "Offline: changes aren't saved until the connection is back";
const NOT_TAKEN = "Your last changes aren't saved: the page is read-only now";

describe("the line above a page", () => {
  it.each<[string, Partial<Parameters<typeof connectionText>[0]>, string | undefined, boolean]>([
    ["all is well", {}, undefined, false],
    ["the server's copy is on its way", { synced: false }, "Loading…", false],
    ["a save takes a while", { slowSave: true }, "Saving…", false],
    ["the page is only read, and the count of changes isn't settled yet", { canEdit: false, slowSave: true }, undefined, false],
    ["the page became read-only before the last changes came through", { canEdit: false, slowSave: true, notTaken: true }, NOT_TAKEN, true],
    ["the server ended the connection", { connection: "asking" }, "Connecting again…", false],
    ["the server ended it while changes were waiting", { connection: "asking", slowSave: true }, "Connecting again…", false],
    ["the server ended it and this device has no copy", { connection: "asking", kept: false }, "Connecting again…", false],
    ["the network is gone", { connection: "down" }, KEPT, true],
    ["the network is gone before the server's copy came", { connection: "down", synced: false }, KEPT, true],
    ["the network is gone and the page came from the server only", { connection: "down", hasLocal: false }, KEPT, true],
    ["the network is gone and nothing is written to this device", { connection: "down", kept: false }, NOT_KEPT, true],
    ["the network is gone and this device never had the page", { connection: "down", synced: false, hasLocal: false }, "Offline: this page hasn't been opened on this device yet", true],
    ["the page holds a block that this app is too old for", { outdated: true, connection: "asking", synced: false }, "This page has blocks that need a newer version of the app. Reload to go on.", true],
    ["a part of the page can't be shown", { unreadable: true }, "Part of this page can't be shown here. Nothing of it is lost, but the page can't be edited. Reload, or update the app.", true],
    ["the network is gone and this device's copy isn't read yet", { connection: "down", synced: false, hasLocal: null, kept: false }, "Offline: this page hasn't been opened on this device yet", true],
  ])("when %s", (_, state, text, warning) => {
    const said = connectionText({ ...well, ...state });
    expect(said?.text).toBe(text);
    expect(!!said?.warning).toBe(warning);
    // Only where loading the app anew helps.
    expect(!!said?.reload).toBe(!!(state.outdated || state.unreadable));
  });

  it("explains what becomes of the changes only where they are kept", () => {
    expect(connectionText({ ...well, connection: "down" })?.help).toBe("They will be sent and merged with everyone else's when the connection comes back.");
    expect(connectionText({ ...well, connection: "down", kept: false })?.help).toBeUndefined();
  });
});
