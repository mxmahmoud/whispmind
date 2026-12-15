import { describe, expect, it, vi } from "vitest";
import { linkAnswer } from "../src/editor/addLink";

// The app's dialogs draw in the page, which these tests don't have.
vi.mock("../src/lib/confirm", () => ({ askText: vi.fn(), showAlert: vi.fn() }));

describe("the editor's link question", () => {
  it("adds nothing when cancelled or left empty", () => {
    expect(linkAnswer(null)).toBeNull();
    expect(linkAnswer("")).toBeNull();
    expect(linkAnswer("   ")).toBeNull();
  });

  it("links web, email and phone addresses, with https:// in front of one written without a scheme", () => {
    expect(linkAnswer("https://example.com/a?b=1")).toEqual({ href: "https://example.com/a?b=1" });
    expect(linkAnswer("HTTP://example.com")).toEqual({ href: "HTTP://example.com" });
    expect(linkAnswer("  example.com/page ")).toEqual({ href: "https://example.com/page" });
    expect(linkAnswer("nas.local:8080/x")).toEqual({ href: "https://nas.local:8080/x" });
    expect(linkAnswer("mailto:a@example.com")).toEqual({ href: "mailto:a@example.com" });
    expect(linkAnswer("tel:+33123456789")).toEqual({ href: "tel:+33123456789" });
  });

  it("refuses addresses that run code or open what isn't a web page", () => {
    for (const typed of [
      "javascript:alert(1)",
      "JavaScript:alert(1)",
      " javascript:alert(1)",
      "java\tscript:alert(1)",
      "java\nscript:alert(1)",
      "\u0001javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      "file:///etc/passwd",
      "blob:https://example.com/1",
    ]) {
      expect(linkAnswer(typed), JSON.stringify(typed)).toBe("refused");
    }
  });

  it("never links to anything but a web, email or phone address, however it is written", () => {
    const tricky = ["\u200bjavascript:alert(1)", "//example.com", "&#106;avascript:alert(1)", "%6Aavascript:alert(1)", "\u0001https://example.com", "localhost:3000"];
    for (const typed of tricky) {
      const answer = linkAnswer(typed);
      // As browsers read a link: without the control characters and spaces around it, nor tabs and line breaks in it.
      if (answer && answer !== "refused") expect(answer.href.replace(/[\u0000-\u0020]/g, ""), JSON.stringify(typed)).toMatch(/^(https?|mailto|tel):/i);
    }
  });
});
