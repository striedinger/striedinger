import { createImageWorkerClient } from "../editing-kit/image-worker-protocol";
import { applyRemoveBackgroundRequest, type RemoveBackgroundRequest } from "./background-removal";

/** Removes backgrounds off the main thread. */
export const removeBackgroundClient = createImageWorkerClient<RemoveBackgroundRequest>(
  function createRemoveBackgroundWorker() {
    return new Worker(new URL("./remove-background-worker.ts", import.meta.url), {
      type: "module",
    });
  },
  applyRemoveBackgroundRequest,
);
