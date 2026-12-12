import { applyPalette, GIFEncoder, quantize } from "gifenc";
import { ALL_FORMATS, BlobSource, CanvasSink, Input } from "mediabunny";

import { localBytes } from "../../../../../../lib/array-buffers";
import { ditherToPalette } from "./dither";
import { planGifFrames } from "./gif-plan";

export interface GifRequest {
  readonly dither: boolean;
  readonly file: File;
  readonly frameRate: number;
  readonly height: number;
  readonly id: number;
  readonly loop: boolean;
  readonly maximumBytes: number | null;
  readonly speed: number;
  readonly trim: { readonly end: number; readonly start: number };
  readonly width: number;
}

export type GifReply =
  | {
      readonly done: number;
      readonly id: number;
      readonly kind: "progress";
      readonly total: number;
    }
  | { readonly blob: Blob; readonly id: number; readonly kind: "done" }
  | { readonly id: number; readonly kind: "too-large" }
  | { readonly id: number; readonly kind: "error" };

function reply(message: GifReply) {
  self.postMessage(message, []);
}

async function encodeGif(request: GifRequest) {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(request.file) });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error("The file has no video track");
    const { delayMilliseconds, timestamps } = planGifFrames({
      end: request.trim.end,
      frameRate: request.frameRate,
      speed: request.speed,
      start: request.trim.start,
    });
    const sink = new CanvasSink(track, {
      alpha: false,
      fit: "fill",
      height: request.height,
      poolSize: 1,
      width: request.width,
    });
    const encoder = GIFEncoder();
    let index = 0;
    for await (const wrapped of sink.canvasesAtTimestamps(timestamps)) {
      index += 1;
      if (!wrapped) continue;
      const context = wrapped.canvas.getContext("2d");
      if (!context) continue;
      const pixels = context.getImageData(0, 0, request.width, request.height).data;
      const palette = quantize(pixels, 256);
      const indices = request.dither
        ? ditherToPalette(pixels, request.width, request.height, palette)
        : applyPalette(pixels, palette);
      encoder.writeFrame(indices, request.width, request.height, {
        delay: delayMilliseconds,
        palette,
        repeat: request.loop ? 0 : -1,
      });
      if (request.maximumBytes !== null && encoder.bytesView().length > request.maximumBytes) {
        reply({ id: request.id, kind: "too-large" });
        return;
      }
      reply({ done: index, id: request.id, kind: "progress", total: timestamps.length });
    }
    encoder.finish();
    reply({
      blob: new Blob([localBytes(encoder.bytes())], { type: "image/gif" }),
      id: request.id,
      kind: "done",
    });
  } catch {
    reply({ id: request.id, kind: "error" });
  } finally {
    input.dispose();
  }
}

self.addEventListener("message", function handleRequest(event: { readonly data: GifRequest }) {
  void encodeGif(event.data);
});

declare const self: Pick<Worker, "postMessage" | "addEventListener" | "removeEventListener">;
