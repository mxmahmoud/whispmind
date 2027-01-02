import { describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript plugin
import { findProvider } from "../plugins/embed/client.js";
// @ts-expect-error plain JavaScript plugin
import { extractMeta } from "../plugins/embed/server.js";

interface Provider {
  name: string;
  src: string;
  height: number | null;
}

const find = (url: string) => findProvider(url) as Provider | null;

describe("embed providers", () => {
  it("recognizes the players' own addresses", () => {
    expect(find("https://www.youtube.com/watch?v=dQw4w9WgXcQ")?.src).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(find("https://youtu.be/dQw4w9WgXcQ")?.src).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(find("https://www.dailymotion.com/video/x8abc12")?.src).toBe("https://www.dailymotion.com/embed/video/x8abc12");
    expect(find("https://vimeo.com/76979871")?.src).toBe("https://player.vimeo.com/video/76979871");
    expect(find("https://player.vimeo.com/video/76979871")?.src).toBe("https://player.vimeo.com/video/76979871");
    expect(find("https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC")).toEqual({
      name: "Spotify",
      src: "https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC",
      height: 152,
    });
    expect(find("https://open.spotify.com/intl-fr/album/abc")).toEqual({ name: "Spotify", src: "https://open.spotify.com/embed/album/abc", height: 352 });
    expect(find("https://www.loom.com/share/abc123")?.src).toBe("https://www.loom.com/embed/abc123");
    expect(find("https://loom.com/embed/abc123")?.src).toBe("https://www.loom.com/embed/abc123");
    expect(find("https://www.figma.com/design/AbC123/x")?.src).toContain("url=https%3A%2F%2Fwww.figma.com%2Fdesign%2FAbC123%2Fx");
    expect(find("https://www.google.com/maps/embed?pb=1")).toEqual({ name: "Google Maps", src: "https://www.google.com/maps/embed?pb=1", height: 400 });
    expect(find("https://www.google.co.uk/maps/embed?pb=1")).toEqual({ name: "Google Maps", src: "https://www.google.com/maps/embed?pb=1", height: 400 });
    expect(find("https://www.google.com.au/maps/embed?pb=1")?.name).toBe("Google Maps");
    expect(find("https://www.google.com/maps/embed/v1/place?key=K&q=Paris#x")?.src).toBe("https://www.google.com/maps/embed/v1/place?key=K&q=Paris");
    expect(find("https://maps.google.com/maps/embed")?.src).toBe("https://www.google.com/maps/embed");
    expect(find("https://codepen.io/some-user/pen/AbCdEf")).toEqual({
      name: "CodePen",
      src: "https://codepen.io/some-user/embed/AbCdEf?default-tab=result",
      height: 400,
    });
  });

  it("shows other sites as a link, even when their address names a player", () => {
    for (const url of [
      "https://evil.example/vimeo.com/123",
      "https://evil.example/?u=vimeo.com/123",
      "https://notvimeo.com/123",
      "https://vimeo.com.evil.example/123",
      "https://evil.example/?v=youtube.com/watch?v=dQw4w9WgXcQ",
      "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ",
      "https://evil.example/dai.ly/x8abc12",
      "https://evil.example/open.spotify.com/track/abc",
      "https://open.spotify.com.evil.example/track/abc",
      "https://evil.example/loom.com/share/abc",
      "https://notloom.com/share/abc",
      "https://loom.com.evil.example/share/abc",
      "https://evil.example/figma.com/file/abc",
      "https://figma.com.evil.example/file/abc",
      "https://evil.example/google.com/maps/embed",
      "https://www.google.evil.example/maps/embed",
      "https://www.google.com/maps/embedded?pb=1",
      "https://evil.example/codepen.io/u/pen/abc",
      "https://notcodepen.io/u/pen/abc",
      "https://codepen.io.evil.example/u/pen/abc",
    ]) {
      expect(find(url), url).toBeNull();
    }
  });

  it("shows a Google Maps embed from Google's own address, whichever host was pasted", () => {
    for (const url of [
      "https://www.google.co.com/maps/embed?pb=1",
      "https://www.google.com.de/maps/embed?pb=1",
      "https://www.google.co.de/maps/embed?pb=1",
      "https://google.xyz/maps/embed?pb=1",
      "http://www.google.fr/maps/embed?pb=1#top",
    ]) {
      expect(find(url), url).toEqual({ name: "Google Maps", src: "https://www.google.com/maps/embed?pb=1", height: 400 });
    }
  });
});

describe("the preview of a link", () => {
  const meta = (html: string) => extractMeta(html, new URL("https://example.org/rooms")) as { title: string; description: string; image: string | null; site: string };

  it("is what the page says of itself", () => {
    expect(
      meta(`<head><title lang="en">Rooms</title><meta property="og:title" content="Rooms &amp; suites &#8211; sea view"><meta content='Quiet &#x26;lt;b&gt; &#9999999; &unknown;' name="description"/><meta property="og:image" content="/a.png">`),
    ).toMatchObject({ title: "Rooms & suites \u2013 sea view", description: "Quiet &lt;b> &#9999999; &unknown;", image: "https://example.org/a.png", site: "example.org" });
    expect(meta("<title>Rooms</title>").title).toBe("Rooms");
    expect(meta("no page at all").title).toBe("example.org");
  });

  it("is short, whatever the page says: the server keeps it for an hour", () => {
    const long = "y".repeat(200_000);
    const { image, ...words } = meta(`<title>${long}</title><meta name="description" content="${long}"><meta property="og:site_name" content="${long}"><meta property="og:image" content="/${long}">`);
    expect(image).toBeNull();
    expect(JSON.stringify(words).length).toBeLessThan(1_200);
  });

  it("doesn't hold up the server on a page that is made to be read slowly", () => {
    const pages = [`<meta ${"a".repeat(300_000)}>`, "<meta ".repeat(85_000), `${"<title".repeat(85_000)}>`, `<meta content=${" ".repeat(300_000)}>`];
    for (const page of pages) {
      const at = performance.now();
      expect(meta(page).site).toBe("example.org");
      expect(performance.now() - at, page.slice(0, 20)).toBeLessThan(3_000);
    }
  });
});
