/// <reference lib="webworker" />

import { serveImageRequests } from "./image-worker-protocol";
import { applyPixelSteps, type PixelStepsRequest } from "./pixel-steps";

serveImageRequests<PixelStepsRequest>(applyPixelSteps);
