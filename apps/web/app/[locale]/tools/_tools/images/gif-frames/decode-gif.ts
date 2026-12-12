import { decompressFrames, parseGIF } from "gifuct-js";

import type { ReadonlyValue } from "../../../../../../lib/values";

import { compositeGifFrames, type CompositedFrame } from "./composite-gif-frames";
import { GifTooLargeError } from "./gif-too-large";

export interface DecodedGif {
  readonly frames: readonly CompositedFrame[];
  readonly height: number;
  readonly width: number;
}

const maxDecodedBytes = 768 * 1024 * 1024;

export function decodeGif(buffer: ArrayBuffer): DecodedGif {
  const parsed = parseGIF(buffer);
  const { width, height } = parsed.lsd;
  const patches = decompressFrames(parsed, true);
  if (width * height * 4 * patches.length > maxDecodedBytes) throw new GifTooLargeError();
  const frames = compositeGifFrames(
    patches.map(function toPatchFrame<FrameType extends (typeof patches)[number]>(
      frame: ReadonlyValue<FrameType>,
    ) {
      return {
        delay: frame.delay,
        dims: frame.dims,
        disposalType: frame.disposalType,
        patch: frame.patch,
      };
    }),
    width,
    height,
  );
  return { frames, height, width };
}
