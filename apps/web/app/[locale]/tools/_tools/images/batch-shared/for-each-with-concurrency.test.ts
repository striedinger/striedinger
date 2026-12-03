import { describe, expect, it } from "vitest";

import { forEachWithConcurrency } from "./for-each-with-concurrency";

async function fail() {
  await Promise.resolve();
  throw new Error("unreadable");
}

describe("forEachWithConcurrency", function () {
  it("never runs more tasks at once than the limit and finishes every item", async function () {
    let running = 0;
    let mostRunning = 0;
    const finished: number[] = [];
    await forEachWithConcurrency([1, 2, 3, 4, 5, 6, 7], 3, async function track(item) {
      running += 1;
      mostRunning = Math.max(mostRunning, running);
      await new Promise(function wait(resolve) {
        setTimeout(resolve, item % 3);
      });
      running -= 1;
      finished.push(item);
    });
    expect(mostRunning).toBe(3);
    expect(
      finished.toSorted(function byValue(left, right) {
        return left - right;
      }),
    ).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("keeps going after a task fails", async function () {
    const finished: string[] = [];
    function finish(name: string) {
      return async function finishTask() {
        await Promise.resolve();
        finished.push(name);
      };
    }
    await forEachWithConcurrency(
      [finish("first"), fail, finish("third")],
      1,
      function runTask(task) {
        return task();
      },
    );
    expect(finished).toEqual(["first", "third"]);
  });
});
