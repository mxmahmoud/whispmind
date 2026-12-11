import { setImmediate } from "node:timers/promises";
import { expect, it } from "vitest";
import { createPreviewQueue } from "../src/database/FileGalleryPreview";

it("limits visible work per gallery and drops canceled waiting work", async () => {
  const queue = createPreviewQueue(4);
  const second = createPreviewQueue(4);
  const started: number[] = [];
  const finish: Array<() => void> = [];
  const controllers = Array.from({ length: 10 }, () => new AbortController());
  for (let index = 0; index < controllers.length; index++) {
    const run = index < 6 ? queue : second;
    run(controllers[index]!.signal, async () => {
      started.push(index);
      await new Promise<void>(resolve => { finish[index] = resolve; });
    });
  }
  expect(started).toEqual([0, 1, 2, 3, 6, 7, 8, 9]);
  controllers[4]!.abort();
  finish[0]!();
  await setImmediate();
  expect(started).toEqual([0, 1, 2, 3, 6, 7, 8, 9, 5]);
  finish.forEach(release => release());
  await setImmediate();
  expect(started).not.toContain(4);
});
