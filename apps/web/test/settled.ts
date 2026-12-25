import { act } from "react";

// What a press or an answer sets off (a notice of React Query, a drawing, an answer of the stand-in server) comes one
// timer after the other, each set by the one before. A single timer of a few milliseconds is over before them on a busy
// machine. So the tests wait by turns: a few milliseconds, then a number of timers that each leave room for one of these.
const TURNS = 10;
const timer = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Waits by turns. For tests in which React draws nothing, or whose own act this is in. */
export async function turns(ms = 5) {
  await timer(ms);
  for (let turn = 0; turn < TURNS; turn++) await timer(0);
}

/** Waits by turns, and React draws at each what has changed until then. */
export async function settled(ms = 5) {
  await act(() => timer(ms));
  for (let turn = 0; turn < TURNS; turn++) await act(() => timer(0));
}
