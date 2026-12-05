/// <reference lib="webworker" />

import { serveWorkerRequests } from "../shared/serve-worker-requests";
import { processTypeScript } from "./process-typescript";

serveWorkerRequests(processTypeScript);
