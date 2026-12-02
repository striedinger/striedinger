/** GIF stores delays in hundredths of a second, and browsers slow anything under 20 ms down. */
const minimumGifDelay = 20;

/** Rounds a delay to what a GIF can store and browsers will honor. */
export function toGifDelay(milliseconds: number) {
  if (!Number.isFinite(milliseconds)) return 100;
  return Math.max(minimumGifDelay, Math.round(milliseconds / 10) * 10);
}

/** The frame delay for a frame rate, such as 40 ms for 25 fps. */
export function framesPerSecondToDelay(framesPerSecond: number) {
  return toGifDelay(1000 / Math.max(0.1, framesPerSecond));
}

/**
 * The NETSCAPE repeat value gifenc writes for how many times the animation plays: 0 loops
 * forever, −1 plays once, and any other number repeats that many more times.
 */
export function toRepeatValue(playCount: number) {
  if (playCount <= 0) return 0;
  return playCount === 1 ? -1 : playCount - 1;
}
