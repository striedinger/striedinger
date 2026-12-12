import { createImageWorkerClient } from "./image-worker-protocol";
import { applyPixelSteps, type PixelStepsRequest } from "./pixel-steps";

export const pixelStepsClient = createImageWorkerClient<PixelStepsRequest>(
  function createPixelStepsWorker() {
    return new Worker(new URL("./pixel-steps-worker.ts", import.meta.url), { type: "module" });
  },
  applyPixelSteps,
);
