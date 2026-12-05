/// <reference lib="webworker" />

import { serveWorkerRequests } from "../batch-shared/worker-runner";
import { resizeImage } from "./resize-image";

serveWorkerRequests(resizeImage);
