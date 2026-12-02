/// <reference lib="webworker" />

import { serveWorkerRequests } from "../encoding-shared/serve-worker-requests";
import { computeDiff } from "./diff-run";

serveWorkerRequests(computeDiff);
