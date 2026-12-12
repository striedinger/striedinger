interface GifPlanOptions {
  readonly end: number;
  readonly frameRate: number;
  readonly speed: number;
  readonly start: number;
}

const maximumGifFrames = 600;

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

export function gifHeightFor(width: number, sourceWidth: number, sourceHeight: number) {
  return Math.max(1, Math.round((width * sourceHeight) / sourceWidth));
}

export function estimateGifSize(
  width: number,
  height: number,
  frameCount: number,
  dithered: boolean,
) {
  const bytesPerPixel = dithered ? 0.7 : 0.45;
  return Math.round(width * height * frameCount * bytesPerPixel + frameCount * 800);
}
