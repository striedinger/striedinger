/// <reference lib="webworker" />

import { serveWorkerRequests } from "../shared/serve-worker-requests";
import { findRowsMatchingPattern } from "./table-operations";

serveWorkerRequests(findRowsMatchingPattern);
