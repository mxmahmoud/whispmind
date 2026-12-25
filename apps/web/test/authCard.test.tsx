import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver } from "@whispmind/shared";

vi.hoisted(() => {
  // The page says which name and logo the instance has.
  const branding = { content: JSON.stringify({ name: "Ideas", customName: true, logoUrl: null }) };
  (globalThis as { document?: unknown }).document = { querySelector: () => branding, documentElement: { style: {} } };
});

import { AuthCard } from "../src/components/ui";
import { brandingKey } from "../src/lib/branding";

const app = globalThis as { whispmindApp?: unknown };
const draw = (client = new QueryClient()) =>
  renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <AuthCard title="Sign in">
        <i data-inside />
      </AuthCard>
    </QueryClientProvider>,
  );

beforeEach(() => setLocaleResolver(() => "en"));
afterEach(() => void delete app.whispmindApp);

describe("the card of the pages without a sidebar", () => {
  it("has the way to the list of servers under it in the Android app", () => {
    app.whispmindApp = { switchServer: () => {} };
    const out = draw();
    const [button] = /<button[^>]*data-switch-server[^>]*>.*?<\/button>/.exec(out) ?? [];
    expect(button).toContain("Switch server");
    // It sends no form, and is large enough for a finger.
    expect(button).toContain('type="button"');
    expect(button).toContain("min-h-11");
    const order = ["data-inside", "data-switch-server", "data-powered-by"].map((mark) => out.indexOf(mark));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[0]).toBeGreaterThan(-1);
  });

  it("has none in a browser and in the desktop app", () => {
    const out = draw();
    expect(out).toContain("data-powered-by");
    expect(out).not.toContain("data-switch-server");
  });

  it("shows the picture of Whispmind's logo, or the instance's own logo at its size", () => {
    const logo = (out: string) => /<img[^>]*data-brand-logo[^>]*>/.exec(out)?.[0];
    expect(logo(draw())).toMatch(/src="\/logo\.webp".* h-20 w-20 /);
    const client = new QueryClient();
    client.setQueryData(brandingKey, { name: "Ideas", customName: true, logoUrl: "/api/branding/logo?v=1" });
    expect(logo(draw(client))).toMatch(/src="\/api\/branding\/logo\?v=1".* h-10 w-10 /);
  });
});
