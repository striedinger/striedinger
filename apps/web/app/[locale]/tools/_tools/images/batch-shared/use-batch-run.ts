"use client";

import { useEffect, useRef, useState } from "react";

export type BatchOutcome<Result> =
  | { readonly error: string; readonly status: "error" }
  | { readonly result: Result; readonly status: "done" };

type BatchProgress = Readonly<{
  readonly done: number;
  readonly total: number;
}>;

const concurrency = 2;

export function useBatchRun<Item extends { readonly id: string }, Result>() {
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
