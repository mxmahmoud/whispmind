import { describe, expect, it } from "vitest";
import { aiStepProblem, buttonStepSchema, t, type AiStep, type AutomationTrigger, type ButtonStep } from "@whispmind/shared";
import { answerResult, taskAnswer } from "../src/ai/runState";
import {
  addressesFromText,
  addressesProblem,
  aiStepFormProblem,
  aiStepWarning,
  aiVariableNames,
  canMoveStep,
  domainsProblem,
  newAiStep,
  unknownAiVariable,
  websitesFromText,
  withAddresses,
} from "../src/buttons/aiStepForm";
import { automationBody, canRunAgain, triggerStepsProblem } from "../src/database/automationForm";

const ai = (patch: Partial<AiStep> = {}): AiStep => ({ ...newAiStep(true), instructions: "Sum up.", ...patch });
const update: ButtonStep = { type: "update_row", values: {} };
const tell: ButtonStep = { type: "notify", to: [{ kind: "runner" }], title: "{{ai.text}}" };
const weekly: AutomationTrigger = {
  type: "schedule",
  frequency: "weekly",
  interval: 1,
  weekdays: [1],
  monthDay: 1,
  time: "08:00",
  timeZone: "UTC",
  startDate: "2030-01-07",
  endDate: null,
};

describe("the AI step of an automation", () => {
  it("starts reading the row when there is one, and the server takes it once it has instructions", () => {
    expect(newAiStep(true).sources).toMatchObject({ row: true, web: false, workspace: false });
    expect(newAiStep(false).sources.row).toBe(false);
    expect(buttonStepSchema.safeParse(ai()).success).toBe(true);
    // Each new step has a list of its own.
    expect(newAiStep(true).sources.domains).not.toBe(newAiStep(true).sources.domains);
  });

  it("stays first: neither it nor its neighbour moves past the other", () => {
    const steps = [ai(), update, tell];
    expect([canMoveStep(steps, 0, -1), canMoveStep(steps, 0, 1), canMoveStep(steps, 1, -1)]).toEqual([false, false, false]);
    expect([canMoveStep(steps, 1, 1), canMoveStep(steps, 2, -1), canMoveStep(steps, 2, 1)]).toEqual([true, true, false]);
  });

  it("gives the variables of what it works out", () => {
    expect(aiVariableNames([ai(), tell])).toEqual(["ai.text", "ai.sources"]);
    const fields = ai({
      output: {
        kind: "fields",
        fields: [
          { name: " Price ", type: "number", hint: "" },
          { name: "", type: "text", hint: "" },
          { name: "a{b}", type: "text", hint: "" },
        ],
      },
    });
    expect(aiVariableNames([fields])).toEqual(["ai.text", "ai.field.Price", "ai.sources"]);
    expect(aiVariableNames([ai({ output: { kind: "rows", databaseId: "d", max: 3, values: {} } })])).toEqual(["ai.count", "ai.text", "ai.sources"]);
    expect(aiVariableNames([update])).toEqual([]);
  });

  it("reads websites typed one per line or with commas, once each, and leaves none out", () => {
    expect(websitesFromText(" example.org,\nexample.com \n\nexample.org; ")).toEqual(["example.org", "example.com"]);
    expect(websitesFromText("  ")).toEqual([]);
    // Words that are no website stay as they were typed, for the server to refuse.
    expect(websitesFromText("not a domain!!\r\nexample.org")).toEqual(["not a domain!!", "example.org"]);
    const sites = (count: number) => ({ domains: websitesFromText(Array.from({ length: count }, (_, i) => `a${i}.example`).join("\n")) });
    expect(sites(21).domains).toHaveLength(21);
    expect(domainsProblem(sites(21))).toBe(t("automation.aiDomainsTooMany", { count: 21, max: 20 }));
    expect([domainsProblem(sites(20)), domainsProblem(sites(0)), domainsProblem(null)]).toEqual([null, null, null]);
  });

  it("reads the pages to read always one address per line, once each, and leaves none out", () => {
    expect(addressesFromText(" https://example.org/pool/hours \r\n\nhttps://example.org/pool/prices\nhttps://example.org/pool/hours ")).toEqual([
      "https://example.org/pool/hours",
      "https://example.org/pool/prices",
    ]);
    // A comma and a semicolon are part of an address; a space never is, so two on one line are two.
    expect(addressesFromText("https://example.org/a,b;c https://example.org/d")).toEqual(["https://example.org/a,b;c", "https://example.org/d"]);
    expect(addressesFromText(Array.from({ length: 8 }, (_, i) => `https://example.org/${i}`).join("\n"))).toHaveLength(8);
    expect(addressesFromText(" \n ")).toEqual([]);
    // What is no address stays as typed, for the server to refuse.
    expect(addressesFromText("example.org/pool")).toEqual(["example.org/pool"]);
  });

  it("says what is wrong with the pages to read always, naming the entry as it was typed", () => {
    const { sources } = newAiStep(false);
    const problem = (text: string) => addressesProblem(withAddresses({ ...sources, web: true }, text));
    expect(addressesProblem(null)).toBeNull();
    expect(addressesProblem(sources)).toBeNull();
    const five = Array.from({ length: 5 }, (_, i) => `https://example.org/${i}`).join("\n");
    expect(problem(five)).toBeNull();
    expect(problem(`${five}\nhttps://example.org/5\nhttps://example.org/6`)).toBe(t("automation.aiAddressesTooMany", { count: 7, max: 5 }));
    // A comma may be part of an address; at its end, or before the next one, it stands between two.
    expect(problem("https://example.org/news/a-1,b.html?ids=1;2")).toBeNull();
    const split = (entry: string) => t("automation.aiAddressesSplit", { entry });
    expect(problem("https://example.org/x, https://example.com/y")).toBe(split("https://example.org/x,"));
    expect(problem("https://example.org/x;\nhttps://example.com/y")).toBe(split("https://example.org/x;"));
    expect(problem("https://example.org/x,https://example.com/y")).toBe(split("https://example.org/x,https://example.com/y"));
    for (const entry of ["www.example.org/hours", "pool", "ftp://example.org/x", "https://alex:secret@example.org/", "https://"])
      expect(problem(entry), entry).toBe(t("error.aiWebAddress", { entry }));
    // As long as the server takes one, and named by its beginning only.
    expect(problem(`https://example.org/${"a".repeat(2100)}`)).toBe(t("error.aiWebAddress", { entry: `https://example.org/${"a".repeat(180)}…` }));
    // With the web turned off too: the server refuses such an entry all the same.
    expect(addressesProblem({ ...sources, addresses: ["www.example.org"] })).toBe(t("error.aiWebAddress", { entry: "www.example.org" }));
  });

  it("keeps the pages to read always with what the step reads, and leaves an empty list out", () => {
    const { sources } = newAiStep(false);
    const named = withAddresses({ ...sources, web: true }, "https://example.org/pool/hours");
    expect(named).toEqual({ ...sources, web: true, addresses: ["https://example.org/pool/hours"] });
    // Emptied again, the step is as one that never had any: an older server and an older app read it alike.
    expect(withAddresses(named, "  ")).toStrictEqual({ ...sources, web: true });
    expect(withAddresses(sources, "")).toStrictEqual(sources);
    expect(named).toHaveProperty("addresses");
  });

  it("says what stops saving it", () => {
    expect(aiStepFormProblem([update])).toBeNull();
    expect(aiStepFormProblem([ai(), tell])).toBeNull();
    expect(aiStepFormProblem([ai({ instructions: "  " })])).toBe("automation.aiEmpty");
    expect(aiStepFormProblem([ai({ instructions: "About {{row.title}}" })])).toBe("automation.aiVariables");
    expect(aiStepFormProblem([ai({ instructions: "Since {{today}}, {{ now }}" })])).toBeNull();
    expect(aiStepFormProblem([update, ai()])).toBe("automation.aiFirst");
    const fields = (...names: string[]) => ai({ output: { kind: "fields", fields: names.map((name) => ({ name, type: "text" as const, hint: "" })) } });
    expect(aiStepFormProblem([fields("a", "")])).toBe("automation.aiNames");
    expect(aiStepFormProblem([fields("a", " A ")])).toBe("automation.aiNames");
    expect(aiStepFormProblem([fields("a", "b")])).toBeNull();
    expect(aiStepFormProblem([ai({ output: { kind: "rows", databaseId: "", max: 3, values: {} } })])).toBe("automation.aiNoDatabase");
    for (const key of ["automation.aiEmpty", "automation.aiNoDatabase"] as const) expect(t(key)).not.toBe(key);
    expect(aiStepProblem([ai(), tell])).toBeNull();
  });

  it("is saved on a schedule without what it reads of a row, and keeps the rest", () => {
    const step = ai({ sources: { ...newAiStep(true).sources, rowUrl: "link", viewId: "v" } });
    const form = { name: "", enabled: true, trigger: weekly, conditions: [], timeZone: null, steps: [step, tell] };
    const { steps } = automationBody(form);
    expect(steps.map((s) => s.type)).toEqual(["ai", "notify"]);
    expect(steps[0]).toEqual({ ...step, sources: { ...step.sources, row: false, rowUrl: null } });
    // The server refuses one that still reads the row.
    expect(triggerStepsProblem(weekly, [step])).toBe("automation.scheduleNoRow");
    expect(triggerStepsProblem(weekly, steps)).toBeNull();
    expect(automationBody({ ...form, trigger: { type: "row_added" } }).steps).toEqual([step, tell]);
  });

  it("finds a value of the steps that the AI step doesn't give, and names it as the field does", () => {
    const uses = (body: string): ButtonStep => ({ type: "notify", to: [{ kind: "runner" }], title: "New", body });
    const fields = ai({ output: { kind: "fields", fields: [{ name: " Count ", type: "number", hint: "" }] } });
    const rows = ai({ output: { kind: "rows", databaseId: "d", max: 3, values: {} } });
    expect(unknownAiVariable([fields, uses("{{ai.field.Count}} {{ AI.Field.count }} {{ai.text}} {{ai.sources}} {{row.title}}")])).toBeNull();
    // How many rows it added is 0 for a text.
    expect(unknownAiVariable([ai(), uses("{{ai.count}}")])).toBeNull();
    // Its result was changed, the value renamed, or the step removed.
    expect(unknownAiVariable([rows, tell, uses("Now {{ ai.field.Count }}")])).toEqual({ step: 3, variable: "Count" });
    expect(unknownAiVariable([fields, uses("{{ai.field.Counted}}")])).toEqual({ step: 2, variable: "Counted" });
    expect(unknownAiVariable([tell])).toEqual({ step: 1, variable: t("value.aiText") });
    // Wherever a step holds a text.
    expect(unknownAiVariable([ai(), { type: "add_row", databaseId: "d", values: { p: "{{ai.field.x}}" }, open: false }])).toMatchObject({ step: 2 });
  });

  it("warns when it would be skipped as things stand on the server", () => {
    expect(aiStepWarning(undefined)).toBeNull();
    expect(aiStepWarning(null)).toBe("automation.aiOff");
    expect(aiStepWarning({ automations: false, available: true })).toBe("automation.aiOff");
    expect(aiStepWarning({ automations: true, available: false })).toBe("automation.aiNoService");
    expect(aiStepWarning({ automations: true, available: true })).toBeNull();
  });

  it("offers to run a failed or skipped run again to its author alone", () => {
    const a = { createdBy: "me" };
    const me = { id: "me", role: "member" as const };
    for (const status of ["error", "skipped"] as const) expect(canRunAgain(a, { status }, me)).toBe(true);
    for (const status of ["ok", "queued", "running", "waiting"] as const) expect(canRunAgain(a, { status }, me)).toBe(false);
    expect(canRunAgain(a, undefined, me)).toBe(false);
    expect(canRunAgain(a, { status: "error" }, { id: "other", role: "member" })).toBe(false);
    expect(canRunAgain(a, { status: "error" }, { id: "other", role: "admin" })).toBe(false);
    expect(canRunAgain(a, { status: "error" }, null)).toBe(false);
  });

  it("shows what a run worked out like an answer", () => {
    const base = { sources: [], notices: ["web_off"], web: false };
    expect(taskAnswer({ ...base, output: { kind: "text", text: "Done." } })).toMatchObject({ text: "Done.", notices: ["web_off"], proposals: 0 });
    expect(taskAnswer({ ...base, output: { kind: "fields", fields: { Price: 3, Note: "two\nlines", Day: null, Paid: true } } })!.text).toBe(
      "- Price: 3\n- Note: two lines\n- Day: –\n- Paid: Yes",
    );
    expect(taskAnswer({ ...base, output: { kind: "rows", rows: [{}, {}] } })!.text).toBe(t("automation.aiRunRows", { count: 2 }));
    expect(taskAnswer({ ...base, output: { kind: "other" } })).toBeNull();
    expect(taskAnswer({ output: { kind: "text", text: "x" } })).toBeNull();
    expect(taskAnswer({ ...base, text: "a question's answer" })).toBeNull();
    expect(answerResult({ ...base, output: { kind: "text", text: "x" } })).toBeNull();
  });
});
