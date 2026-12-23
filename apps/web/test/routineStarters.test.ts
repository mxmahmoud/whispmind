import { describe, expect, it } from "vitest";
import { automationSaveInput } from "@whispmind/shared";
import { bodyOf, leftToDo, newForm, withResult, type RoutineForm } from "../src/routines/form";
import type { Offers } from "../src/routines/offers";
import { ROUTINE_STARTER_IDS, shownStarters, STARTER_NEEDS } from "../src/routines/starters";

// The ready-made starts: which are offered, and that each leaves exactly its blanks to fill in.

const ALEX = { id: "u1", role: "member" as const };
const ALL: Offers = { ai: true, web: true, weather: true };

const start = (starter: string, databaseId?: string) => newForm(ALEX, ALL, { starter, databaseId });
const left = (form: RoutineForm) => leftToDo(form).map((l) => `${l.section}:${l.key.replace("routine.left.", "")}`);

describe("the starters offered", () => {
  it("are those the server can run", () => {
    expect(shownStarters(ALL)).toEqual([...ROUTINE_STARTER_IDS]);
    expect(shownStarters({ ai: false, web: false, weather: false })).toEqual(["times", "remind", "added", "weekly"]);
    expect(shownStarters({ ai: true, web: false, weather: false })).toEqual(["times", "remind", "added", "weekly", "summary"]);
    // Web search alone helps nobody: the task needs AI.
    expect(shownStarters({ ai: false, web: true, weather: true })).toEqual(["times", "remind", "added", "weekly", "rain"]);
    expect(STARTER_NEEDS).toEqual({ times: null, remind: null, added: null, weekly: null, rain: "weather", web: "ai+web", summary: "ai" });
  });
});

describe("a starter", () => {
  it("names the routine after its label and saves it off, to the owner alone", () => {
    for (const id of ROUTINE_STARTER_IDS) {
      const form = start(id);
      expect([id, form.name.length > 0, form.enabled, form.access.edit]).toEqual([id, true, false, "owner"]);
    }
    expect(start("rain").name).toBe("Tell me when rain is forecast");
  });

  it("lists exactly its blanks", () => {
    expect(left(start("times"))).toEqual(["what:message"]);
    expect(left(start("remind"))).toEqual(["when:database", "when:column"]);
    expect(left(start("added"))).toEqual(["when:database"]);
    expect(left(start("weekly"))).toEqual(["what:database"]);
    expect(left(start("rain"))).toEqual(["when:place"]);
    expect(left(start("web"))).toEqual(["what:instructions", "result:database"]);
    expect(left(start("summary"))).toEqual(["read:read", "result:page"]);
  });

  it("uses the database it is opened in", () => {
    expect(left(start("remind", "db1"))).toEqual(["when:column"]);
    expect(left(start("added", "db1"))).toEqual([]);
    expect(left(start("weekly", "db1"))).toEqual([]);
    expect(left(start("web", "db1"))).toEqual(["what:instructions"]);
  });

  it("lists nothing once its blanks are filled, and is then accepted", () => {
    const finished: Record<string, RoutineForm> = {
      times: { ...start("times"), message: { type: "notify", to: [{ kind: "runner" }], title: "Water the plants" } },
      remind: { ...start("remind", "db1"), when: { type: "date_reached", propertyId: "p_due", offset: { n: 1, unit: "days" } } },
      added: start("added", "db1"),
      weekly: start("weekly", "db1"),
      rain: { ...start("rain"), conditions: [{ type: "weather", place: { name: "Lyon", latitude: 45.76, longitude: 4.83 }, day: 1, is: "rain" }] },
      web: ((f) => ({ ...f, task: { ...f.task, instructions: "News about gardens" } }))(start("web", "db1")),
      summary: ((f) => withResult({ ...f, task: { ...f.task, sources: { ...f.task.sources, databases: [{ id: "db2", viewId: null }] } } }, { to: "append", pageId: "pg1" }))(start("summary")),
    };
    for (const [id, form] of Object.entries(finished)) {
      expect([id, left(form)]).toEqual([id, []]);
      expect([id, automationSaveInput.safeParse(bodyOf(form)).success]).toEqual([id, true]);
    }
  });

  it("fills in what section 1.6 says", () => {
    expect(start("times")).toMatchObject({ kind: "message", when: { type: "schedule", frequency: "weekly" } });
    expect(start("remind").when).toMatchObject({ type: "date_reached", offset: { n: 1, unit: "days" } });
    expect(start("added").when).toEqual({ type: "row_added" });
    expect(start("weekly")).toMatchObject({ kind: "steps", steps: [{ type: "add_row" }] });
    expect(start("rain")).toMatchObject({ when: { type: "schedule", frequency: "daily", time: "07:00" }, conditions: [{ type: "weather", is: "rain", day: 1 }] });
    expect(start("web").task).toMatchObject({ sources: { web: true }, result: { to: "rows", max: 5 }, told: { body: "{{result}}", when: "changed" } });
    expect(start("summary")).toMatchObject({ when: { weekdays: [1] }, task: { result: { to: "append" } } });
    expect(start("summary").task.instructions).not.toBe("");
  });
});
