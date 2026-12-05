/// <reference lib="webworker" />

import { serveWorkerRequests } from "../../developer/encoding-shared/serve-worker-requests";
import { runDetection } from "./redact-text";

serveWorkerRequests(runDetection);
