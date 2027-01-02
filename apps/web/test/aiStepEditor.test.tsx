import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { t, type AiInfo, type AiStep, type DatabaseData, type DatabaseProperty } from "@whispmind/shared";

// The shared UI components read the page's branding tag when they load; there is no page here.
vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { AiStepEditor } from "../src/buttons/AiStepEditor";
import { newAiStep } from "../src/buttons/aiStepForm";
import { ButtonEditor } from "../src/buttons/ButtonEditor";

const prop = (id: string, name: string, type: DatabaseProperty["type"]): DatabaseProperty => ({ id, name, type, config: {}, position: 0 });
const database = {
  id: "db1",
  properties: [prop("p_title", "Name", "title"), prop("p_link", "Address", "url")],
  views: [{ id: "v1", name: "Due soon" }],
  rows: [],
} as unknown as DatabaseData;
const usage = { open: 0, openMax: 2, usedHour: 0, perHour: 10, usedDay: 0, perDay: 20 };
const info = (patch: Partial<AiInfo> = {}) => ({ available: true, automations: true, web: true, budget: null, usage, ...patch }) as AiInfo;

const render = (step: AiStep, over: { info?: AiInfo | null; hasRow?: boolean } = {}) => {
  const client = new QueryClient();
  client.setQueryData(["ai-info"], over.info === undefined ? info() : over.info);
  client.setQueryData(["database", "db1"], database);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <AiStepEditor
        step={step}
        onChange={() => {}}
        databaseId="db1"
        rowDb={over.hasRow === false ? null : database}
        hasRow={over.hasRow !== false}
        databases={[{ id: "db1", title: "Tasks", icon: null } as never]}
        instructions={<textarea data-instructions />}
        plain={(children) => <div>{children}</div>}
        columnValues={(db) => <div data-own-values={db.id} />}
      />
    </QueryClientProvider>,
  );
};

/** A text as it stands in the markup. */
const shown = (key: Parameters<typeof t>[0]) => renderToStaticMarkup(<>{t(key)}</>);
/** The words between the tags, as they stand in the markup. */
const words = (html: string) => [...html.matchAll(/>([^<>]+)(?=<)/g)].map((m) => m[1]).join("");

describe("the editor of an AI step", () => {
  it("offers what the step may read, the row only where there is one", () => {
    const html = render(newAiStep(true));
    expect(html).toContain("data-instructions");
    expect(html).toContain(shown("automation.aiRow"));
    expect(html).toContain(shown("automation.aiRowUrl"));
    expect(html).toContain("Due soon");
    expect(html).toContain(shown("automation.aiWorkspace"));
    expect(html).toContain(shown("automation.aiWebHint"));
    const scheduled = render(newAiStep(false), { hasRow: false });
    expect(scheduled).not.toContain(shown("automation.aiRow"));
    expect(scheduled).not.toContain(shown("automation.aiRowUrl"));
    expect(scheduled).toContain(shown("automation.aiViewRows"));
  });

  it("says when more websites are listed than a step holds, and shows all of them", () => {
    const { sources, ...rest } = newAiStep(false);
    const listed = (count: number) => render({ ...rest, sources: { ...sources, domains: Array.from({ length: count }, (_, i) => `site${i + 1}.example`) } }, { hasRow: false });
    expect(listed(20)).not.toContain("data-ai-domains-problem");
    const html = listed(21);
    expect(html).toContain(renderToStaticMarkup(<>{t("automation.aiDomainsTooMany", { count: 21, max: 20 })}</>));
    expect(html).toContain("site21.example");
  });

  it("asks for the pages to read always while the step uses the web, and shows the list as long as there is one", () => {
    const step = newAiStep(false);
    const named = { ...step.sources, addresses: ["https://example.org/pool/hours"] };
    const on = render({ ...step, sources: { ...named, web: true } }, { hasRow: false });
    expect(on).toContain(shown("automation.aiAddresses"));
    expect(on).toContain(shown("automation.aiAddressesHint"));
    expect(on).toContain("https://example.org/pool/hours");
    expect(on).not.toContain("data-ai-addresses-problem");
    // Turned off, the list stays with the step, and in view: an entry that is refused can still be corrected.
    const off = render({ ...step, sources: named }, { hasRow: false });
    expect(off).toContain("https://example.org/pool/hours");
    expect(off).toContain(shown("automation.aiAddressesOff"));
    expect(off).not.toContain(shown("automation.aiAddressesHint"));
    // Without one there is nothing to ask for, also with the websites, which hold for the address in a row too.
    const sites = render({ ...step, sources: { ...step.sources, rowUrl: "p_link", domains: ["example.org"] } });
    expect(sites).toContain(shown("automation.aiDomains"));
    expect(sites).not.toContain("data-ai-addresses");
    // What is wrong with an entry is said under the box.
    const wrong = render({ ...step, sources: { ...named, web: true, addresses: ["https://example.org/x,", "https://example.org/y"] } });
    expect(wrong).toContain(renderToStaticMarkup(<>{t("automation.aiAddressesSplit", { entry: "https://example.org/x," })}</>));
  });

  it("says when AI steps are off, have no service or can't search", () => {
    expect(render(newAiStep(true), { info: null })).toContain(shown("automation.aiOff"));
    expect(render(newAiStep(true), { info: info({ automations: false }) })).toContain(shown("automation.aiOff"));
    expect(render(newAiStep(true), { info: info({ available: false }) })).toContain(shown("automation.aiNoService"));
    expect(render(newAiStep(true), { info: info({ web: false }) })).toContain(shown("automation.aiWebOff"));
    expect(render(newAiStep(true))).not.toContain(shown("automation.aiOff"));
  });

  it("offers to say nothing when there is nothing, for a text alone", () => {
    const offered = (html: string) => /data-routine-option="mayBeEmpty".*?aria-checked="(\w+)"/s.exec(html)?.[1];
    expect(offered(render(newAiStep(true)))).toBe("false");
    expect(offered(render({ ...newAiStep(true), output: { kind: "text", mayBeEmpty: true } }))).toBe("true");
    expect(offered(render({ ...newAiStep(true), output: { kind: "rows", databaseId: "db1", max: 3, values: {} } }))).toBeUndefined();
  });

  it("shows the parts of each kind of result", () => {
    const fields = render({ ...newAiStep(true), output: { kind: "fields", fields: [{ name: "Price", type: "number", hint: "" }] } });
    expect(fields).toContain('value="Price"');
    expect(fields).toContain(shown("automation.aiAddField"));
    const rows = render({ ...newAiStep(true), output: { kind: "rows", databaseId: "db1", max: 4, values: {} } });
    expect(rows).toContain('data-own-values="db1"');
    expect(words(rows)).toContain(shown("automation.aiRowsHint"));
  });

  it("is in the steps of an automation, and stays first", () => {
    const client = new QueryClient();
    client.setQueryData(["ai-info"], info());
    const steps = [
      { ...newAiStep(false), instructions: "Sum up." },
      { type: "notify" as const, to: [{ kind: "runner" as const }], title: "" },
    ];
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <ButtonEditor
          initial={{ label: "", color: "default", steps: [], form: null }}
          rowDatabaseId={null}
          pageId={null}
          defaultLabel=""
          onSave={() => {}}
          onClose={() => {}}
          automation={{ title: "Automation", head: null, databaseId: "db1", settings: null, steps, setSteps: () => {} }}
        />
      </QueryClientProvider>,
    );
    expect(html).toContain("data-ai-step");
    // The AI step doesn't move, and the step after it can't go above it.
    const moves = [...html.matchAll(new RegExp(`aria-label="${t("button.moveUp")}"[^>]*`, "g"))].map((m) => m[0].includes("disabled"));
    expect(moves).toEqual([true, true]);
  });
});

describe("the AI step where what it reads is set elsewhere", () => {
  it("draws no source control, and still wraps the other parts as before", () => {
    const step = newAiStep(true);
    const client = new QueryClient();
    client.setQueryData(["ai-info"], info());
    client.setQueryData(["database", "db1"], database);
    const draw = (hideSources: boolean) => {
      let wrapped = 0;
      const html = renderToStaticMarkup(
        <QueryClientProvider client={client}>
          <AiStepEditor
            step={step}
            onChange={() => {}}
            databaseId="db1"
            rowDb={database}
            hasRow
            databases={[]}
            instructions={<textarea data-instructions />}
            plain={(children) => (wrapped++, <div data-plain>{children}</div>)}
            columnValues={() => null}
            hideSources={hideSources}
          />
        </QueryClientProvider>,
      );
      return { html, wrapped };
    };
    const hidden = draw(true);
    for (const part of ["data-ai-sources", "Due soon"]) expect(hidden.html).not.toContain(part);
    for (const key of ["automation.aiRow", "automation.aiWorkspace", "automation.aiWeb"] as const) expect(hidden.html).not.toContain(shown(key));
    expect(hidden.html).toContain("data-instructions");
    expect(hidden.html).toContain("data-ai-output");
    // The part with the result is still wrapped.
    expect(hidden.wrapped).toBe(draw(false).wrapped - 1);
    expect(hidden.wrapped).toBeGreaterThan(0);
  });
});
