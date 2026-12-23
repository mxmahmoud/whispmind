import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ADMIN_SECTIONS, adminPath, adminTarget } from "../src/admin/sections";

// Which section an address of Administration stands for.

describe("the addresses of Administration", () => {
  it("opens on Users at /admin", () => {
    expect(adminTarget(undefined, "")).toEqual({ show: "users" });
  });

  it("leads each old anchor to its page", () => {
    for (const id of ADMIN_SECTIONS) expect(adminTarget(undefined, `#${id}`), id).toEqual({ redirect: `/admin/${id}` });
    expect(adminPath("sso")).toBe("/admin/sso");
  });

  it("ignores an anchor it does not know", () => {
    for (const hash of ["#nope", "#", "#SSO", "#admin-sso", "sso"]) expect(adminTarget(undefined, hash), hash).toEqual({ show: "users" });
  });

  it("shows the section its address names, whatever the anchor", () => {
    expect(adminTarget("ai", "#users")).toEqual({ show: "ai" });
    for (const id of ADMIN_SECTIONS) expect(adminTarget(id, ""), id).toEqual({ show: id });
  });

  it("sends an unknown section to /admin", () => {
    for (const section of ["nope", "Users", "setup", "constructor"]) expect(adminTarget(section, "#sso"), section).toEqual({ redirect: "/admin" });
  });

  it("has 17 sections in the menu's order, none twice, none named setup", () => {
    expect(ADMIN_SECTIONS.join(" ")).toBe(
      "users groups guests invite backups mail sso branding covers fonts templates sites forms ai security activity plugins",
    );
    expect(new Set(ADMIN_SECTIONS).size).toBe(17);
    // /admin/setup is the setup assistant.
    expect(ADMIN_SECTIONS as readonly string[]).not.toContain("setup");
  });

  it("brings the single sign-on test back to its section", () => {
    const sso = readFileSync(join(__dirname, "../src/pages/SsoAdmin.tsx"), "utf8");
    expect(sso).toContain("next=/admin/sso");
    expect(sso).not.toContain('next=/admin"');
  });
});
