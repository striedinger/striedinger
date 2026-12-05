/// <reference lib="webworker" />

import { serveWorkerRequests } from "../shared/serve-worker-requests";
import { processJsonSchema } from "./process-json-schema";

serveWorkerRequests(processJsonSchema);
