import { describe, expect, it } from "vitest";
import { imageImportsChange } from "../src/lib/imageImportHosts";

describe("the image import switch", () => {
  it("saves the hosts typed and not saved yet with the switch, so that imports never start open to any host", () => {
    expect(imageImportsChange(true, "images.example.org\n CDN.example.net, ")).toEqual({
      imageImports: true,
      imageImportHosts: ["images.example.org", "cdn.example.net"],
    });
    // A list emptied on purpose is saved too.
    expect(imageImportsChange(true, "")).toEqual({ imageImports: true, imageImportHosts: [] });
  });

  it("leaves the saved list alone when nothing was typed, or when imports are turned off", () => {
    expect(imageImportsChange(true, null)).toEqual({ imageImports: true });
    expect(imageImportsChange(false, "images.example.org")).toEqual({ imageImports: false });
  });
});
