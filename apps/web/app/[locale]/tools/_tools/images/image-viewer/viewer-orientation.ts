export interface ViewerOrientation {
  readonly flipHorizontal: boolean;
  readonly flipVertical: boolean;
  readonly quarterTurns: number;
}

export const uprightOrientation: ViewerOrientation = {
  flipHorizontal: false,
  flipVertical: false,
  quarterTurns: 0,
};

export function getOrientedSize(width: number, height: number, orientation: ViewerOrientation) {
  return orientation.quarterTurns % 2 === 1 ? { width: height, height: width } : { width, height };
}

export function rotateOrientation(orientation: ViewerOrientation, direction: -1 | 1) {
  return { ...orientation, quarterTurns: (orientation.quarterTurns + direction + 4) % 4 };
}

export function getOrientationTransform(orientation: ViewerOrientation) {
  const scaleX = orientation.flipHorizontal ? -1 : 1;
  const scaleY = orientation.flipVertical ? -1 : 1;
  return `scale(${scaleX}, ${scaleY}) rotate(${orientation.quarterTurns * 90}deg)`;
}

export function stepIndex(index: number, delta: number, count: number) {
  if (count <= 0) return 0;
  return (((index + delta) % count) + count) % count;
}
