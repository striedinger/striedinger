/// <reference lib="webworker" />

import { parseTableRequest } from "./parse-table-request";
import { serveWorkerRequests } from "./serve-worker-requests";

serveWorkerRequests(parseTableRequest);
