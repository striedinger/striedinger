/// <reference lib="webworker" />

import { serveWorkerRequests } from "../batch-shared/worker-runner";
import { runComparison, type CompareResponse } from "./compare-engine";

serveWorkerRequests(runComparison, function transferDiff(response: CompareResponse) {
  return response.kind === "diff" ? [response.diff.buffer] : [];
});
