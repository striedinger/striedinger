/// <reference lib="webworker" />

import { serveWorkerRequests } from "../shared/serve-worker-requests";
import { convertData } from "./convert-data";

serveWorkerRequests(convertData);
