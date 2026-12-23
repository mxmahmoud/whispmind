import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { t, type AutomationTrigger, type DatabaseData, type DatabaseProperty } from "@whispmind/shared";
import { ConditionsEditor } from "../src/database/AutomationConditions";
import { newRowCondition, newWeatherCondition } from "../src/database/automationForm";

// The shared UI components read the page's branding tag when they load; there is no page here.
vi.hoisted(() => {
  (globalThis as { document?: unknown }).document = { querySelector: () => null, documentElement: {} };
});

const prop = (id: string, name: string, type: DatabaseProperty["type"]): DatabaseProperty => ({ id, name, type, config: {}, position: 0 });
const data = { id: "db1", properties: [prop("p_title", "Name", "title"), prop("p_sum", "Total", "formula")], rows: [], related: {}, people: {} } as unknown as DatabaseData;

/** What the server tells the editor about its settings (routes/settings.ts); null: not known yet. */
const policy = (weather: boolean) => ({ enabled: true, privateNetworks: false, weather });

const render = (
  trigger: Parameters<typeof ConditionsEditor>[0]["trigger"],
  conditions: Parameters<typeof ConditionsEditor>[0]["conditions"],
  server: ReturnType<typeof policy> | null = policy(true),
) => {
  const client = new QueryClient();
  if (server) client.setQueryData(["webhook-policy"], server);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <ConditionsEditor data={data} trigger={trigger} conditions={conditions} onChange={() => {}} />
    </QueryClientProvider>,
  );
};

describe("the Only if block", () => {
  it("offers a weather condition only while the server has the weather turned on", () => {
    expect(render({ type: "row_added" }, [], policy(true))).toContain("data-add-weather-condition");
    expect(render({ type: "row_added" }, [], policy(false))).not.toContain("data-add-weather-condition");
    // Not known yet (the answer is on its way): not offered either.
    const unknown = render({ type: "row_added" }, [], null);
    expect(unknown).not.toContain("data-add-weather-condition");
    expect(unknown).toContain("data-add-row-condition");
  });

  it("keeps showing a weather condition that is already there when the weather is turned off", () => {
    const html = render({ type: "row_added" }, [{ ...newWeatherCondition(), place: { name: "Lyon", latitude: 45.76, longitude: 4.84 } }], policy(false));
    expect(html).toContain('data-automation-condition="weather"');
    expect(html).not.toContain("data-add-weather-condition");
  });

  it("speaks of turning the weather on only while it is off", () => {
    const text = (server: ReturnType<typeof policy> | null) => render({ type: "row_added" }, [newWeatherCondition()], server);
    expect(text(policy(false))).toContain(t("widget.weatherOff"));
    expect(text(policy(true))).toContain(t("automation.weather.help"));
    for (const server of [policy(true), null]) expect(text(server)).not.toContain(t("widget.weatherOff"));
  });

  it("says the steps always run while there is no condition, and offers both kinds", () => {
    const html = render({ type: "row_added" }, []);
    expect(html).toContain(t("automation.onlyNone"));
    expect(html).toContain("data-add-row-condition");
    expect(html).toContain("data-add-weather-condition");
  });

  it("offers only the weather on a schedule, and shows no row condition left over from another trigger", () => {
    const schedule: AutomationTrigger = { type: "schedule", frequency: "daily", interval: 1, weekdays: [], monthDay: 1, time: "08:00", timeZone: "UTC", startDate: "2026-11-02", endDate: null };
    const html = render(schedule, [newRowCondition(data)!]);
    expect(html).not.toContain("data-add-row-condition");
    expect(html).not.toContain('data-automation-condition="row"');
    expect(html).toContain(t("automation.onlyNone"));
  });

  it("shows a row condition and a weather condition, with a note about the incomplete place", () => {
    const html = render({ type: "row_added" }, [newRowCondition(data)!, newWeatherCondition()]);
    expect(html).toContain('data-automation-condition="row"');
    expect(html).toContain('data-automation-condition="weather"');
    expect(html).toContain(t("automation.onlyHelp"));
    // The row condition lists only the columns it can read: not the formula.
    expect(html).toContain("Name");
    expect(html).not.toContain(">Total<");
    expect(html).toContain("data-condition-problem");
  });

  it("shows a temperature field only for temperature conditions", () => {
    const place = { name: "Lyon", latitude: 45.76, longitude: 4.84 };
    const rain = render({ type: "row_added" }, [{ ...newWeatherCondition(), place }]);
    expect(rain).toContain("Lyon");
    expect(rain).not.toContain(t("automation.weather.value"));
    const warm = render({ type: "row_added" }, [{ ...newWeatherCondition(), place, is: "max_above", value: 25 }]);
    expect(warm).toContain(t("automation.weather.value"));
    expect(warm).toContain('value="25"');
    expect(warm).not.toContain("data-condition-problem");
  });
});

describe("the Only if block without a database", () => {
  const withoutDatabase = (trigger: AutomationTrigger, conditions: Parameters<typeof ConditionsEditor>[0]["conditions"]) => {
    const client = new QueryClient();
    client.setQueryData(["webhook-policy"], policy(true));
    return renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <ConditionsEditor data={null} trigger={trigger} conditions={conditions} onChange={() => {}} />
      </QueryClientProvider>,
    );
  };

  it("offers a weather condition and no row condition", () => {
    const html = withoutDatabase({ type: "manual" }, []);
    expect(html).toContain("data-add-weather-condition");
    expect(html).not.toContain("data-add-row-condition");
  });

  it("shows a weather condition, with the note about a place still to choose", () => {
    const html = withoutDatabase({ type: "manual" }, [newWeatherCondition()]);
    expect(html).toContain('data-automation-condition="weather"');
    expect(html).toContain("data-condition-problem");
  });
});
