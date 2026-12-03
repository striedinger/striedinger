"use client";

import type { OperationResult, TableOperationRequest } from "./table-operations";

import { patternTimeoutMilliseconds } from "../shared/limits";
import { useWorkerComputation } from "../shared/use-worker-computation";

function createApplyOperationWorker() {
  return new Worker(new URL("./apply-operation-worker.ts", import.meta.url), { type: "module" });
}

async function loadApplyTableOperation() {
  return (await import("./table-operations")).applyTableOperationRequest;
}

/**
 * Applies an operation that runs the person's regular expression in a worker, stopping
 * patterns that backtrack for too long instead of freezing the page.
 */
export function useTableOperationWorker(request: TableOperationRequest | null) {
  return useWorkerComputation<TableOperationRequest, OperationResult>({
    createWorker: createApplyOperationWorker,
    loadFallback: loadApplyTableOperation,
    request,
    timeoutMilliseconds: patternTimeoutMilliseconds,
  });
}
