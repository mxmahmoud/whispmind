import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, type DatabaseData, type DatabaseRow, type PageSummary } from "@whispmind/shared";

// The Enter that ends a word typed in Japanese or Chinese is the input method's: it chooses nothing in a menu, sends no comment
// and saves no name that is only half typed. The rule itself is in confirm.test.ts.

vi.hoisted(() => {
  // The shared UI components read the page as they load; the editor, reached through the row preview, too.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async () => ({ pages: [], users: [], attachment: { filename: "plan.pdf" } }),
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
vi.mock("../src/database/Popover", () => ({ Popover: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("../src/components/PageMenu", () => ({ PageMenu: ({ onRename }: { onRename: () => void }) => <button data-rename onClick={onRename} />, toElement: () => null }));
vi.mock("../src/components/SpaceMove", () => ({ DRAG_SPACE_TYPE: "space", PendingSpaceMoveDialog: () => null, readDraggedSpace: () => null }));

import { ValueList } from "../src/buttons/ValueList";
import { Composer } from "../src/comments/CommentsPanel";
import { PageTree } from "../src/components/PageTree";
import { submitOnEnter } from "../src/components/QuickCapture";
import { AddFilterMenu } from "../src/database/Filters";
import { RowMenu } from "../src/database/RowMenu";
import { FileNameInput } from "../src/pdf/RenameFile";
import { propsOf, type FakeNode } from "./fakeDom";
import { all, click, does, draw, setup, teardown, type } from "./routineStandIn";

const done = vi.fn();
const nothing = () => {};
const DATA = { id: "db1", title: "Ideas", role: "full", properties: [{ id: "p_note", name: "Note", type: "text", config: {}, position: 0 }], views: [], rows: [], people: {} } as unknown as DatabaseData;
const ROW = { id: "r1", title: "Plans", icon: null, values: {}, createdAt: "2030-01-02T10:00:00.000Z", updatedAt: "2030-01-02T10:00:00.000Z" } as unknown as DatabaseRow;
const PAGE = { id: "p1", parentId: null, position: 0, title: "Plans", icon: null, kind: "page", workspaceId: "w1" } as unknown as PageSummary;
const anchor = {} as HTMLElement;

beforeEach(() => {
  setup();
  done.mockClear();
});
afterEach(teardown);

/** Every way in which a browser says that a key is the input method's. */
const COMPOSING = [{ isComposing: true, keyCode: 229 }, { isComposing: true, keyCode: 13 }, { isComposing: false, keyCode: 229 }];
const field = () => all("input, textarea")[0]!;
/** Presses Enter in the field: what is around it hears of the key too, as in a browser. */
async function enter(native: object = { isComposing: false, keyCode: 13 }) {
  const target = field();
  await does(() => {
    for (let node: FakeNode | null = target; node; node = node.parentNode)
      propsOf(node).onKeyDown?.({ key: "Enter", target, currentTarget: { blur: done, form: { requestSubmit: done } }, nativeEvent: native, preventDefault: nothing, stopPropagation: nothing });
  });
}

describe("the Enter of an input method", () => {
  it.each<[string, () => Promise<void>]>([
    ["add a filter", () => draw(<AddFilterMenu anchor={anchor} data={DATA} config={{}} onClose={nothing} onAdd={done} onAdvanced={nothing} />)],
    [
      "the menu of a row",
      () => draw(<RowMenu data={DATA} rows={[ROW]} anchor={anchor} actions={{} as never} editable={false} rowHref={() => "/page/r1"} onClose={done} />),
    ],
    [
      "a comment",
      async () => {
        await draw(<Composer onSubmit={async (body) => done(body)} />);
        await does(() => propsOf(field()).onChange({ target: { value: "Looks good", selectionStart: 10 } }));
      },
    ],
    [
      "the name of a file",
      async () => {
        await draw(<FileNameInput attachmentId="a1" name="scan.pdf" onDone={done} />);
        await type(field(), "plan.pdf");
      },
    ],
    [
      "the name of a page in the sidebar",
      async () => {
        await draw(<PageTree nodes={[{ page: PAGE, children: [] }]} workspaceId="w1" editable all={[PAGE]} />);
        await click(all("button").find((b) => b.getAttribute("aria-label") === t("page.options")));
        await click(all("[data-rename]")[0]);
      },
    ],
    [
      "the values of a step",
      () =>
        draw(
          <ValueList id="v" entries={["calculation"]} words="" active={0} onActive={nothing} onChoose={done} onClose={nothing} searching onSearch={nothing} />,
        ),
    ],
    ["a note for the inbox", () => draw(<textarea onKeyDown={submitOnEnter} />)],
  ])("is not taken in %s, and the one after it is", async (_, open) => {
    await open();
    for (const how of COMPOSING) await enter(how);
    expect(done).not.toHaveBeenCalled();
    await enter();
    expect(done).toHaveBeenCalledOnce();
  });
});
