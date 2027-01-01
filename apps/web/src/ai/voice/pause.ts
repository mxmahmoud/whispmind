/** When a person has begun to speak, and when they have finished: by how loud the microphone is. */

/** Silence that ends a turn, after something was said (ms). */
export const PAUSE_MS = 1500;
/** The same for a recognition, which tells of a word once it was said: who goes on is known only after the next one (ms). */
export const WORDS_PAUSE_MS = PAUSE_MS + 500;
/** How long a sound has to last to be speech: a click or a knock is shorter (ms). */
const SPEECH_MS = 120;
/** The quietest and the loudest level (0 to 1) that can count as the room's own noise. */
const FLOOR = { least: 0.003, most: 0.04 };

/**
 * Follows the level of the microphone. `hear(level, now)` says "speaking" once somebody speaks, "over" once they have been
 * quiet for `pauseMs`, else "quiet". What the room sounds like is learnt as it goes, so that a fan is not taken for a voice.
 */
export function createPause(pauseMs = PAUSE_MS) {
  let floor = 0.01;
  let spoke = false;
  let loudSince: number | null = null;
  let quietSince = 0;
  let wordAt = 0;
  return {
    hear(level: number, now: number): "quiet" | "speaking" | "over" {
      // Down at once, up slowly: a pause between two words shows the room, a long word must not become it.
      floor = Math.min(FLOOR.most, Math.max(FLOOR.least, level < floor ? floor * 0.8 + level * 0.2 : floor * 1.004));
      if (level > Math.max(0.012, floor * 2.5)) {
        loudSince ??= now;
        quietSince = now;
        if (now - loudSince >= SPEECH_MS) {
          spoke = true;
          wordAt = now;
        }
      } else {
        loudSince = null;
        if (!spoke) quietSince = now;
      }
      if (!spoke) return "quiet";
      return now - quietSince >= pauseMs ? "over" : "speaking";
    },
    /** For how long nothing was heard since something was said (ms), and when that was speech last: no click, and no knock. */
    quietFor: (now: number) => (spoke ? now - quietSince : 0),
    wordAt: () => wordAt,
    /** It is loud just now: a click, or the beginning of a word. */
    isLoud: () => loudSince !== null,
    /** Somebody speaks already. */
    goesOn(now: number) {
      spoke = true;
      quietSince = wordAt = now;
    },
    /** Waits anew for somebody to speak, in the room it knows by now. */
    again() {
      spoke = false;
      loudSince = null;
    },
  };
}
