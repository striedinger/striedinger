interface GifPlanOptions {
  end: number;
  frameRate: number;
  /** Playback speed; 2 plays twice as fast by sampling the source twice as far apart. */
  speed: number;
  start: number;
}

/** The largest number of frames one GIF may hold. */
export const maximumGifFrames = 600;

/**
 * The source times to sample and the delay between frames. The GIF plays at `frameRate`, and
 * GIF delays are whole hundredths of a second, so the delay is rounded to them.
 */
export function planGifFrames(options: GifPlanOptions) {
  const length = Math.max(0, options.end - options.start);
  const step = options.speed / options.frameRate;
  const count = Math.min(maximumGifFrames, Math.max(1, Math.floor(length / step + 1e-9)));
  const timestamps = Array.from({ length: count }, function timeAt(_, index) {
    return options.start + index * step;
  });
  const delayMilliseconds = Math.max(20, Math.round(100 / options.frameRate) * 10);
  return { delayMilliseconds, timestamps };
}

/** The GIF's height for a width, keeping the source aspect, rounded to whole pixels. */
export function gifHeightFor(width: number, sourceWidth: number, sourceHeight: number) {
  return Math.max(1, Math.round((width * sourceHeight) / sourceWidth));
}

/**
 * A rough GIF size in bytes. LZW compresses flat areas well and dithering noise poorly, so
 * dithered frames cost more per pixel.
 */
export function estimateGifSize(
  width: number,
  height: number,
  frameCount: number,
  dithered: boolean,
) {
  const bytesPerPixel = dithered ? 0.7 : 0.45;
  return Math.round(width * height * frameCount * bytesPerPixel + frameCount * 800);
}
