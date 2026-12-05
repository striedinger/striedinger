export interface ViewerOrientation {
  flipHorizontal: boolean;
  flipVertical: boolean;
  /** Clockwise quarter turns, from 0 to 3. */
  quarterTurns: number;
}

export const uprightOrientation: ViewerOrientation = {
  flipHorizontal: false,
  flipVertical: false,
  quarterTurns: 0,
};

/** The image's size on screen after rotating. */
export function getOrientedSize(width: number, height: number, orientation: ViewerOrientation) {
  return orientation.quarterTurns % 2 === 1 ? { width: height, height: width } : { width, height };
}

/** Turns clockwise (1) or counterclockwise (−1) by a quarter. */
export function rotateOrientation(orientation: ViewerOrientation, direction: -1 | 1) {
  return { ...orientation, quarterTurns: (orientation.quarterTurns + direction + 4) % 4 };
}

/** The CSS transform that rotates, then mirrors the image as seen on screen. */
export function getOrientationTransform(orientation: ViewerOrientation) {
  const scaleX = orientation.flipHorizontal ? -1 : 1;
  const scaleY = orientation.flipVertical ? -1 : 1;
  return `scale(${scaleX}, ${scaleY}) rotate(${orientation.quarterTurns * 90}deg)`;
}

/** Steps through a list, wrapping around at either end. */
export function stepIndex(index: number, delta: number, count: number) {
  if (count <= 0) return 0;
  return (((index + delta) % count) + count) % count;
}
