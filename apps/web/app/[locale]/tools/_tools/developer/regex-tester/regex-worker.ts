/// <reference lib="webworker" />

import { serveWorkerRequests } from "../encoding-shared/serve-worker-requests";
import { runRegex } from "./regex-run";

serveWorkerRequests(runRegex);
