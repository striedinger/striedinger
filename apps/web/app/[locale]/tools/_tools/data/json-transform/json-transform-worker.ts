/// <reference lib="webworker" />

import { serveWorkerRequests } from "../shared/serve-worker-requests";
import { transformJson } from "./transform-json";

serveWorkerRequests(transformJson);
