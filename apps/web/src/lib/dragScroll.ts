import { headerOver } from "./pageHeader";

// While something is dragged near the top or the bottom of its page, the page scrolls: a block, a row of a table, a card, an
// entry of a calendar, selected text. By themselves browsers do so in the last few pixels only, which at the top lie under
// the page's bar. A row beside its page scrolls in its own panel, and the page behind stays. What starts elsewhere (the
// sidebar, the tab bar, a dialog) scrolls nothing, and neither does a file dragged in from outside: no drag starts here then.

/** How near the top or bottom something scrolls the page, in pixels: at most a quarter of what is seen, so that a middle stays. */
const EDGE = 56;
/** How fast, in pixels a second: where that begins, and at the very edge. */
const SLOWEST = 80;
const FASTEST = 1400;
/** What only passes by scrolls nothing. */
const WAIT_MS = 200;
/** Nothing heard of the drag for so long: the pointer has left the window, or what is dragged was taken away and nobody says that it ended. */
const LOST_MS = 700;
/** Pictures may come late: the page doesn't leap then. */
const LONGEST_FRAME_MS = 50;

/** How fast something at the height `y` scrolls what is seen from `top` to `bottom`, in pixels a second; upwards it is negative. */
export function edgeSpeed(y: number, top: number, bottom: number, edge = EDGE): number {
  const zone = Math.min(edge, (bottom - top) / 4);
  if (zone <= 0) return 0;
  const depth = Math.min(0, y - top - zone) + Math.max(0, y - bottom + zone);
  return Math.sign(depth) * (depth && SLOWEST + (FASTEST - SLOWEST) * Math.min(1, Math.abs(depth) / zone) ** 2);
}

/** Holds a speed back for a moment, each time that it begins or turns round: what only passes by an edge scrolls nothing. */
export function patience() {
  /** Which way it is to scroll (-1, 0, 1), and since when. */
  let towards = 0;
  let since = 0;
  return (speed: number, now: number) => {
    if (Math.sign(speed) !== towards) {
      towards = Math.sign(speed);
      since = now;
    }
    return now - since < WAIT_MS ? 0 : speed;
  };
}

/** Scrolls picture by picture at a speed of its own, which is the same way in a second however many pictures there are: down, or to the right. */
export function steadyScroll(side: "top" | "left" = "top") {
  let last: number | undefined;
  /** What was too little to scroll by. */
  let rest = 0;
  return (part: Element, speed: number, now: number) => {
    const way = rest + (speed * Math.min(now - (last ?? now), LONGEST_FRAME_MS)) / 1000;
    const whole = Math.trunc(way);
    last = now;
    rest = way - whole;
    // At once: pages scroll softly (index.css), and every picture would begin another glide.
    if (whole) part.scrollBy({ [side]: whole, behavior: "instant" });
  };
}

/** What scrolls around the start of a drag, if that is a page or a row beside it, and nothing lies over it there (a dialog, a panel). */
export function scrolledAround(target: EventTarget | null): Element | null {
  const node = target as Node | null;
  // Selected text is dragged by its text.
  const start = node?.nodeType === 3 ? node.parentElement : (node as Element | null);
  const part = start?.closest?.("[data-row-peek] .nt-smooth-scroll, main") ?? null;
  for (let el = start; el && el !== part; el = el.parentElement) if (getComputedStyle(el).position === "fixed") return null;
  return part;
}

let installed = false;

export function installDragScroll(target: Window = window) {
  if (installed) return;
  installed = true;
  let part: Element | null = null;
  let pointer = { x: 0, y: 0, heard: 0 };
  let frame = 0;
  let held = patience();
  const scroll = steadyScroll();

  const tick = (now: number) => {
    frame = 0;
    if (!part || now - pointer.heard > LOST_MS) return;
    const { left, right, top, bottom } = part.getBoundingClientRect();
    const beside = pointer.x < left || pointer.x > right;
    const speed = beside ? 0 : edgeSpeed(pointer.y, top + headerOver(part), bottom);
    scroll(part, held(speed, now), now);
    frame = requestAnimationFrame(tick);
  };
  const end = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    part = null;
  };

  // Capturing: a database keeps the start of its drags from the page around it.
  target.addEventListener(
    "dragstart",
    (e) => {
      end();
      part = scrolledAround(e.target);
    },
    true,
  );
  target.addEventListener(
    "dragover",
    (e) => {
      if (!part) return;
      pointer = { x: e.clientX, y: e.clientY, heard: performance.now() };
      if (frame) return;
      held = patience();
      frame = requestAnimationFrame(tick);
    },
    true,
  );
  // The last one: a drag that was refused as it started ends as a press does.
  for (const over of ["drop", "dragend", "pointerup"]) target.addEventListener(over, end, true);
}
