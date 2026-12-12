"use client";

import type { PatternFilterRequest } from "./table-operations";

import { patternTimeoutMilliseconds } from "../shared/limits";
import { useWorkerComputation } from "../shared/use-worker-computation";

function createFilterRowsWorker() {
  return new Worker(new URL("./filter-rows-worker.ts", import.meta.url), { type: "module" });
}

async function loadFindRowsMatchingPattern() {
  return (await import("./table-operations")).findRowsMatchingPattern;
}

export function usePatternRowFilter(request: PatternFilterRequest | null) {
  return useWorkerComputation<PatternFilterRequest, number[]>({
    createWorker: createFilterRowsWorker,
    loadFallback: loadFindRowsMatchingPattern,
    request,
    timeoutMilliseconds: patternTimeoutMilliseconds,
  });
}
