import type { WorkerTaskMessage } from "../generators-shared/run-worker-task";

import { extractPalette, type PaletteColor, type PaletteMethod } from "./extract-palette";

export interface PaletteRequest {
  colorCount: number;
  method: PaletteMethod;
  pixels: Uint8ClampedArray;
}

self.addEventListener("message", function findPalette(event: MessageEvent<PaletteRequest>) {
  const { colorCount, method, pixels } = event.data;
  let reply: WorkerTaskMessage<PaletteColor[]>;
  try {
    reply = { kind: "result", result: extractPalette(pixels, colorCount, method) };
  } catch (error) {
    reply = { kind: "error", message: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(reply, []);
});

declare const self: Pick<Worker, "postMessage" | "addEventListener" | "removeEventListener">;
