import { describe, expect, it } from "vitest";
import { askedFor } from "../src/lib/askedFor";

// Where a sign-in leads. signInFocus.test.tsx follows the whole way; these are the addresses themselves.

const opened = (from: unknown) => askedFor({ from });

describe("the address that was asked for before the sign-in", () => {
  it.each(["/", "/page/p1", "/page/p1?comment=c1#block-b1", "/tasks?back=//other.example", "/page/p1#a//b", "/capture?text=C:\\Ideas#a\\b", "/page/a//b", "/loginx"])("is opened when it is %j", (from) => {
    expect(opened(from)).toBe(from);
  });

  it.each([
    // They name another host, also when that is the one addresses are read against here.
    "//other.example/page/p1",
    "//app.invalid/page/p1",
    "//app.invalid:80//x",
    "//user@app.invalid/x",
    "///app.invalid/x",
    "/\\app.invalid/x",
    "\\/app.invalid/x",
    "http://app.invalid/page/p1",
    // They do so once a browser has read them: it drops tabs and line breaks, and works the dots out.
    "/\t/app.invalid/x",
    "/\n/app.invalid/x",
    "/.//app.invalid/x",
    "/x/..//other.example/x",
    "/%2e//app.invalid/x",
    "/.\\/app.invalid/x",
    "/page\\p1",
    "/login",
    "/./login",
    "page/p1",
    "",
    undefined,
    7,
  ])("is the start page when it is %j", (from) => {
    expect(opened(from)).toBe("/");
  });

  it("is the start page when there is none", () => {
    expect([null, undefined, {}].map((state) => askedFor(state))).toEqual(["/", "/", "/"]);
  });
});
