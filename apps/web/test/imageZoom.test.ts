import { describe, expect, it } from "vitest";
import { boundedZoom, clamp, distance, DOUBLE_TAP_ZOOM, middle, NO_ZOOM, pinchGoesOn, zoomAt } from "../src/editor/imageZoom";

// A phone held upright, with an image fitted to its width, in the middle of the screen.
const SCREEN = { width: 400, height: 800 };
const IMAGE = { width: 400, height: 300 };
const CENTRE = { x: 200, y: 400 };
const finger = (x: number, y: number) => ({ clientX: x, clientY: y });

describe("zooming an image with fingers", () => {
  it("measures two fingers", () => {
    expect(distance(finger(100, 100), finger(400, 500))).toBe(500);
    expect(middle(finger(100, 100), finger(300, 500))).toEqual({ x: 200, y: 300 });
    expect(clamp(7, 1, 6)).toBe(6);
    expect(clamp(0.4, 1, 6)).toBe(1);
  });

  it("keeps the spot between the fingers in place", () => {
    // A spot 100 px right of the image's centre and 50 px above it stays under the fingers at twice the size.
    const at = { x: 300, y: 350 };
    const z = zoomAt(NO_ZOOM, 2, CENTRE, at);
    expect(z).toEqual({ scale: 2, x: -100, y: 50 });
    // Where that spot of the image is drawn: the centre, moved, plus its offset at the new scale.
    expect({ x: CENTRE.x + z.x + 2 * 100, y: CENTRE.y + z.y + 2 * -50 }).toEqual(at);
  });

  it("follows the fingers when they move while pinching", () => {
    const z = zoomAt(NO_ZOOM, 2, CENTRE, { x: 300, y: 350 }, { x: 320, y: 380 });
    expect(z).toEqual({ scale: 2, x: -80, y: 80 });
  });

  it("zooms on from an image already zoomed and moved", () => {
    const from = { scale: 2, x: -100, y: 50 };
    // The same spot of the image is still under the fingers at three times the size.
    const z = zoomAt(from, 3, CENTRE, { x: 300, y: 350 });
    expect(z).toEqual({ scale: 3, x: -200, y: 100 });
  });

  it("zooms in on the spot of a double tap", () => {
    const z = zoomAt(NO_ZOOM, DOUBLE_TAP_ZOOM, CENTRE, { x: 200, y: 400 });
    expect(z).toEqual({ scale: DOUBLE_TAP_ZOOM, x: 0, y: 0 });
  });

  it("goes on moving a zoomed image with the finger left down after a pinch", () => {
    expect(pinchGoesOn({ scale: 2, x: -100, y: 50 }, finger(250, 420))).toEqual({ x: 250, y: 420 });
    // Both fingers up: the pinch is over.
    expect(pinchGoesOn({ scale: 2, x: -100, y: 50 }, undefined)).toBeNull();
  });

  it("puts the image back in the middle after a pinch back to its size, its fingers lifted one at a time", () => {
    // Pinched in, then back out to 1x (where the scale stops) while the fingers drifted 30 px right and 20 px up.
    const z = zoomAt(NO_ZOOM, 1, CENTRE, { x: 200, y: 400 }, { x: 230, y: 380 });
    expect(z).toEqual({ scale: 1, x: 30, y: -20 });
    // The first finger lifts: the one left down doesn't move an image at its size, the pinch is over there...
    expect(pinchGoesOn(z, finger(260, 380))).toBeNull();
    // ...and the image settles in the middle, not where the fingers left it.
    expect(boundedZoom(z, IMAGE, SCREEN)).toBe(NO_ZOOM);
  });
});

describe("keeping a zoomed image on the screen", () => {
  it("goes back to rest when barely zoomed", () => {
    expect(boundedZoom({ scale: 1, x: 40, y: -20 }, IMAGE, SCREEN)).toBe(NO_ZOOM);
    expect(boundedZoom({ scale: 1.005, x: 0, y: 0 }, IMAGE, SCREEN)).toBe(NO_ZOOM);
  });

  it("stops the image when its edge reaches the screen's", () => {
    // Twice the size: 800 px wide on a 400 px screen, so 200 px of play each way; 600 px high on 800: none.
    expect(boundedZoom({ scale: 2, x: 500, y: 300 }, IMAGE, SCREEN)).toEqual({ scale: 2, x: 200, y: 0 });
    const left = boundedZoom({ scale: 2, x: -500, y: -300 }, IMAGE, SCREEN);
    expect([left.scale, left.x, Math.abs(left.y)]).toEqual([2, -200, 0]);
    expect(boundedZoom({ scale: 2, x: 120, y: 0 }, IMAGE, SCREEN)).toEqual({ scale: 2, x: 120, y: 0 });
  });

  it("lets a tall zoom move up and down", () => {
    // Four times: 1200 px high on an 800 px screen, 200 px of play up and down.
    expect(boundedZoom({ scale: 4, x: 0, y: 900 }, IMAGE, SCREEN)).toEqual({ scale: 4, x: 0, y: 200 });
  });
});
