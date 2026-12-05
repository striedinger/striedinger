/// <reference lib="webworker" />

import { serveWorkerRequests } from "../shared/serve-worker-requests";
import { processJsonDiff } from "./process-json-diff";

serveWorkerRequests(processJsonDiff);
