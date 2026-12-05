"use client";

import { useEffect, useRef, useState } from "react";

export type BatchOutcome<Result> =
  | { error: string; status: "error" }
  | { result: Result; status: "done" };

type BatchProgress = Readonly<{
  done: number;
  total: number;
}>;

const concurrency = 2;

/**
 * Processes a batch of images a few at a time and keeps each one's outcome by id. Starting a new
 * run or resetting discards the outcomes of a run still in flight. Leaving the page, including
 * when Next.js keeps it hidden for back navigation, cancels the run and keeps finished outcomes.
 */
export function useBatchRun<Item extends { id: string }, Result>() {
  const [outcomes, setOutcomes] = useState<Readonly<Record<string, BatchOutcome<Result>>>>({});
  const [progress, setProgress] = useState<BatchProgress | null>(null);
  const runIdRef = useRef(0);

  useEffect(function cancelWhenHidden() {
    return function cancelRun() {
      runIdRef.current += 1;
      setProgress(null);
    };
  }, []);

  async function run(
    items: readonly Item[],
    process: (item: Item) => Promise<Result>,
    describeError: (error: unknown) => string,
  ) {
    runIdRef.current += 1;
    const runId = runIdRef.current;
    setOutcomes({});
    setProgress({ done: 0, total: items.length });
    let nextIndex = 0;
    const collected: Record<string, BatchOutcome<Result>> = {};

    async function work(): Promise<void> {
      const item = items[nextIndex];
      nextIndex += 1;
      if (!item || runIdRef.current !== runId) return;
      let outcome: BatchOutcome<Result>;
      try {
        outcome = { result: await process(item), status: "done" };
      } catch (error) {
        outcome = { error: describeError(error), status: "error" };
      }
      if (runIdRef.current !== runId) return;
      collected[item.id] = outcome;
      setOutcomes(function storeOutcome(current) {
        return { ...current, [item.id]: outcome };
      });
      setProgress(function advance(current) {
        return current ? { ...current, done: current.done + 1 } : current;
      });
      return work();
    }

    await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, work));
    if (runIdRef.current === runId) setProgress(null);
    return runIdRef.current === runId ? collected : null;
  }

  function reset() {
    runIdRef.current += 1;
    setOutcomes({});
    setProgress(null);
  }

  return { isRunning: progress !== null, outcomes, progress, reset, run };
}
