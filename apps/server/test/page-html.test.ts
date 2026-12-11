import { describe, expect, it } from "vitest";
import { brandIndexHtml } from "../src/branding.js";
import { sitePageHtml } from "../src/sites.js";

const PAGE = `<html><head><title>Whispmind</title><meta name="apple-mobile-web-app-title" content="Whispmind"></head><body>app</body></html>`;

describe("names and titles written into the web app's page", () => {
  it("are written as they are, even with $ patterns in them", () => {
    const title = "Prices in $ and $' and $&";
    const site = sitePageHtml(PAGE, { title, tags: `<meta property="og:title" content="$'" />` }, null);
    expect(site).toContain("<title>Prices in $ and $&#39; and $&amp;</title>");
    expect(site).toContain(`<meta property="og:title" content="$'" />`);
    expect(site.match(/<title>/g)).toHaveLength(1);
    expect(site.match(/<\/body>/g)).toHaveLength(1);

    const branded = brandIndexHtml(PAGE, { name: "Acme $' $&", customName: true, logoUrl: null }, null);
    expect(branded).toContain("<title>Acme $&#39; $&amp;</title>");
    expect(branded).toContain(`content="Acme $&#39; $&amp;"`);
    expect(branded.match(/<title>/g)).toHaveLength(1);
    expect(branded.match(/<\/body>/g)).toHaveLength(1);
  });
});
