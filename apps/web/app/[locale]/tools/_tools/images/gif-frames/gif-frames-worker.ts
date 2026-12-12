import type { WorkerTaskMessage } from "../generators-shared/run-worker-task";

import { decodeGif, type DecodedGif } from "./decode-gif";
import { GifTooLargeError, gifTooLargeMessage } from "./gif-too-large";

self.addEventListener("message", function decodeFrames(event: { readonly data: ArrayBuffer }) {
  try {
    const decoded = decodeGif(event.data);
    const reply: WorkerTaskMessage<DecodedGif> = { kind: "result", result: decoded };
    self.postMessage(
      reply,
      decoded.frames.map(function selectBuffer(frame) {
        return frame.pixels.buffer;
      }),
    );
  } catch (error) {
    const reply: WorkerTaskMessage<DecodedGif> = {
      kind: "error",
      message: error instanceof GifTooLargeError ? gifTooLargeMessage : String(error),
    };
    self.postMessage(reply, []);
  }
});

declare const self: Pick<Worker, "postMessage" | "addEventListener" | "removeEventListener">;
