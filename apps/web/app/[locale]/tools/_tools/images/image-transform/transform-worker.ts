/// <reference lib="webworker" />

import { serveWorkerRequests } from "../batch-shared/worker-runner";
import { transformImage } from "./render-transform";

serveWorkerRequests(transformImage);
