/// <reference lib="webworker" />

import { serveWorkerRequests } from "../shared/serve-worker-requests";
import { queryJson } from "./query-json";

serveWorkerRequests(queryJson);
