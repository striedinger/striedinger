/// <reference lib="webworker" />

import { serveWorkerRequests } from "../shared/serve-worker-requests";
import { applyTableOperationRequest } from "./table-operations";

serveWorkerRequests(applyTableOperationRequest);
