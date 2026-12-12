const minimumGifDelay = 20;

export function toGifDelay(milliseconds: number) {
  if (!Number.isFinite(milliseconds)) return 100;
  return Math.max(minimumGifDelay, Math.round(milliseconds / 10) * 10);
}

export function framesPerSecondToDelay(framesPerSecond: number) {
  return toGifDelay(1000 / Math.max(0.1, framesPerSecond));
}

export function toRepeatValue(playCount: number) {
  if (playCount <= 0) return 0;
  return playCount === 1 ? -1 : playCount - 1;
}
