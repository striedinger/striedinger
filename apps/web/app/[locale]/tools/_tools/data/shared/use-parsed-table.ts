"use client";

import type { ParsedTable, ParseTableRequest } from "./parse-table-request";

import { useWorkerComputation } from "./use-worker-computation";

function createParseTableWorker() {
  return new Worker(new URL("./parse-table-worker.ts", import.meta.url), { type: "module" });
}

async function loadParseTable() {
  return (await import("./parse-table-request")).parseTableRequest;
}

/** Parses delimited text in a worker whenever the request changes. */
export function useParsedTable(request: ParseTableRequest | null) {
  return useWorkerComputation<ParseTableRequest, ParsedTable>({
    createWorker: createParseTableWorker,
    loadFallback: loadParseTable,
    request,
  });
}
