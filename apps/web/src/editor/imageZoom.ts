/**
 * The geometry of the image viewer's touch gestures: how far the image is zoomed and moved from where it rests (fitted,
 * in the middle of the screen), in CSS pixels.
 */
export type Zoom = { scale: number; x: number; y: number };
export type ScreenPoint = { x: number; y: number };

export const NO_ZOOM: Zoom = { scale: 1, x: 0, y: 0 };
export const MAX_ZOOM = 6;
export const DOUBLE_TAP_ZOOM = 2.5;

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

type Finger = { clientX: number; clientY: number };

export function distance(a: Finger, b: Finger): number {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

export function middle(a: Finger, b: Finger): ScreenPoint {
  return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
}

/**
 * Zooms to `scale`, the point of the image that was under `at` ending up under `to` (the same spot, unless the fingers
 * moved). `centre` is where the middle of the image is when it is neither moved nor zoomed.
 */
export function zoomAt(from: Zoom, scale: number, centre: ScreenPoint, at: ScreenPoint, to: ScreenPoint = at): Zoom {
  // The point of the image (from its centre, unzoomed) under the finger.
  const lx = (at.x - centre.x - from.x) / from.scale;
  const ly = (at.y - centre.y - from.y) / from.scale;
  return { scale, x: to.x - centre.x - scale * lx, y: to.y - centre.y - scale * ly };
}

/**
 * A pinch losing one of its two fingers: where the finger still down goes on moving the image from, when it is zoomed.
 * Null when the pinch is over: no finger left, or an image back at its size, which one finger doesn't move. The image
 * then settles, back in the middle if it isn't zoomed, wherever the fingers had drifted it.
 */
export function pinchGoesOn(z: Zoom, rest: Finger | undefined): ScreenPoint | null {
  return rest && z.scale > 1 ? { x: rest.clientX, y: rest.clientY } : null;
}

/**
 * The zoom, kept from drifting the image off the screen: an image no larger than the screen stays in the middle, a
 * larger one stops when its edge reaches the screen's. Barely zoomed, it goes back to rest.
 */
export function boundedZoom(z: Zoom, image: { width: number; height: number }, screen: { width: number; height: number }): Zoom {
  if (z.scale <= 1.01) return NO_ZOOM;
  const maxX = Math.max(0, (image.width * z.scale - screen.width) / 2);
  const maxY = Math.max(0, (image.height * z.scale - screen.height) / 2);
  return { scale: z.scale, x: clamp(z.x, -maxX, maxX), y: clamp(z.y, -maxY, maxY) };
}
