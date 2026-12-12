import type { WorkerTaskMessage } from "../generators-shared/run-worker-task";

import { getVisionMatrix, simulatePixels, type VisionType } from "./simulate-color-vision";

export interface ColorVisionRequest {
  readonly pixels: Readonly<Uint8ClampedArray>;
  readonly severity: number;
  readonly types: readonly VisionType[];
}

self.addEventListener(
  "message",
  function simulateTypes(event: { readonly data: ColorVisionRequest }) {
    const { pixels, severity, types } = event.data;
    try {
      const results = types.map(function simulateType(type) {
        return simulatePixels(pixels.slice(), getVisionMatrix(type, severity));
      });
      const reply: WorkerTaskMessage<Uint8ClampedArray[]> = { kind: "result", result: results };
      self.postMessage(
        reply,
        results.map(function selectBuffer<ResultType extends Uint8ClampedArray>(
          result: Readonly<ResultType>,
        ) {
          return result.buffer;
        }),
      );
    } catch (error) {
      const reply: WorkerTaskMessage<Uint8ClampedArray[]> = {
        kind: "error",
        message: error instanceof Error ? error.message : String(error),
      };
      self.postMessage(reply, []);
    }
  },
);

declare const self: Pick<Worker, "postMessage" | "addEventListener" | "removeEventListener">;
