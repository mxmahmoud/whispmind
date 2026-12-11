import { expect, it } from "vitest";
import { dominantPreviewAspect, galleryObjectFit } from "@whispmind/shared";

const portrait = { width: 600, height: 840 };
const landscape = { width: 1600, height: 900 };
const square = { width: 500, height: 500 };

it("defaults to auto: images of the frame's orientation still fill it", () => {
  expect(galleryObjectFit({}, landscape)).toBe("cover");
  expect(galleryObjectFit({}, square)).toBe("cover");
  expect(galleryObjectFit({}, portrait)).toBe("contain");
  expect(galleryObjectFit({ previewAspect: "portrait" }, portrait)).toBe("cover");
});

it("applies an explicit fit whatever the image", () => {
  expect(galleryObjectFit({ imageFit: "contain" }, landscape)).toBe("contain");
  expect(galleryObjectFit({ imageFit: "cover" }, portrait)).toBe("cover");
});

it("auto shows the whole image only when its orientation differs from the frame", () => {
  expect(galleryObjectFit({ imageFit: "auto" }, portrait)).toBe("contain");
  expect(galleryObjectFit({ imageFit: "auto" }, landscape)).toBe("cover");
  expect(galleryObjectFit({ imageFit: "auto", previewAspect: "portrait" }, portrait)).toBe("cover");
  expect(galleryObjectFit({ imageFit: "auto", previewAspect: "portrait" }, landscape)).toBe("contain");
  expect(galleryObjectFit({ imageFit: "auto" }, square)).toBe("cover");
  expect(galleryObjectFit({ imageFit: "auto" }, null)).toBe("cover");
  expect(galleryObjectFit({ imageFit: "auto" }, { width: 0, height: 0 })).toBe("cover");
});

it("an auto frame takes the orientation most measured previews have", () => {
  expect(dominantPreviewAspect([])).toBe("landscape");
  expect(dominantPreviewAspect([portrait, portrait, landscape])).toBe("portrait");
  expect(dominantPreviewAspect([portrait, landscape])).toBe("landscape");
  expect(dominantPreviewAspect([portrait, square, landscape])).toBe("landscape");
  expect(dominantPreviewAspect([portrait, { width: 0, height: 0 }])).toBe("portrait");
});
