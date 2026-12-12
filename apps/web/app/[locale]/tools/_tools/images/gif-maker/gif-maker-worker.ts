import { GIFEncoder, quantize, type GifPalette } from "gifenc";

import type { WorkerTaskMessage } from "../generators-shared/run-worker-task";

import { indexFrame } from "./dither-frame";
import { toRepeatValue } from "./gif-timing";

export interface GifFrameInput {
  readonly delay: number;
  readonly pixels: Readonly<Uint8ClampedArray>;
}

export interface GifEncodeRequest {
  readonly colors: number;
  readonly dither: boolean;
  readonly frames: readonly GifFrameInput[];
  readonly height: number;
  readonly paletteMode: "global" | "frame";
  readonly playCount: number;
  readonly transparent: boolean;
  readonly width: number;
}

type GifEncodeMessage = WorkerTaskMessage<Uint8Array, number>;

const globalSampleLimit = 600_000;

function post<MessageType extends GifEncodeMessage>(
  message: Readonly<MessageType>,
  buffer?: Readonly<ArrayBuffer>,
) {
  self.postMessage(message, buffer ? [buffer] : []);
}

function samplePixels(frames: readonly GifFrameInput[]) {
  const total = frames.reduce(function countPixels(sum, frame) {
    return sum + frame.pixels.length / 4;
  }, 0);
  const step = Math.max(1, Math.ceil(total / globalSampleLimit));
  const sample = new Uint8ClampedArray(Math.ceil(total / step) * 4 + 4);
  let length = 0;
  let counter = 0;
  for (const frame of frames) {
    for (let index = 0; index < frame.pixels.length; index += 4) {
      if (counter % step === 0) {
        sample.set(frame.pixels.subarray(index, index + 4), length);
        length += 4;
      }
      counter += 1;
    }
  }
  return sample.subarray(0, length);
}

function createPalette(
  pixels: Readonly<Uint8ClampedArray>,
  colors: number,
  transparent: boolean,
): GifPalette {
  return transparent
    ? quantize(pixels, colors, { format: "rgba4444", oneBitAlpha: true })
    : quantize(pixels, colors);
}

function findTransparentIndex<PaletteType extends GifPalette>(
  palette: Readonly<PaletteType>,
  transparent: boolean,
) {
  if (!transparent) return -1;
  return palette.findIndex(function isClear(color: readonly number[]) {
    return color[3] === 0;
  });
}

self.addEventListener("message", function encodeGif(event: { readonly data: GifEncodeRequest }) {
  const request = event.data;
  try {
    const encoder = GIFEncoder();
    const globalPalette =
      request.paletteMode === "global"
        ? createPalette(samplePixels(request.frames), request.colors, request.transparent)
        : undefined;
    for (const [index, frame] of request.frames.entries()) {
      const palette =
        globalPalette ?? createPalette(frame.pixels, request.colors, request.transparent);
      const transparentIndex = findTransparentIndex(palette, request.transparent);
      const indices = indexFrame(frame.pixels, request.width, request.height, palette, {
        dither: request.dither,
        transparentIndex,
      });
      encoder.writeFrame(indices, request.width, request.height, {
        palette,
        delay: frame.delay,
        repeat: toRepeatValue(request.playCount),
        ...(transparentIndex >= 0 ? { transparent: true, transparentIndex, dispose: 2 } : {}),
      });
      post({ kind: "progress", progress: (index + 1) / request.frames.length });
    }
    encoder.finish();
    const bytes = encoder.bytes();
    post({ kind: "result", result: bytes }, bytes.buffer);
  } catch (error) {
    post({ kind: "error", message: error instanceof Error ? error.message : String(error) });
  }
});

declare const self: Pick<Worker, "postMessage" | "addEventListener" | "removeEventListener">;
