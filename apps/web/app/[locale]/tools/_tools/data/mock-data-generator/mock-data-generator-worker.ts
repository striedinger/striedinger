/// <reference lib="webworker" />

import { serveWorkerRequests } from "../shared/serve-worker-requests";
import { generateMockData } from "./generate-mock-data";

serveWorkerRequests(generateMockData);
