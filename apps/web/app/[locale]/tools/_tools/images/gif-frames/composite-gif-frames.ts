/** One decoded GIF image block: a patch of RGBA pixels placed somewhere on the canvas. */
export interface GifPatchFrame {
  delay: number;
  dims: { height: number; left: number; top: number; width: number };
  /** 0–1 keep, 2 clear to transparent, 3 restore what was there before this frame. */
  disposalType: number;
  /** RGBA pixels of the patch; transparent pixels have zero alpha. */
  patch: Uint8ClampedArray;
}

export interface CompositedFrame {
  delay: number;
  pixels: Uint8ClampedArray;
}

/**
 * Renders each GIF frame as the full picture a viewer shows: patches are drawn over the
 * previous state, transparent pixels let it show through, and each frame's disposal method
 * decides what the next frame starts from.
 */
export function compositeGifFrames(
  frames: readonly GifPatchFrame[],
  width: number,
  height: number,
): CompositedFrame[] {
  const canvas = new Uint8ClampedArray(width * height * 4);
  const composited: CompositedFrame[] = [];
  for (const frame of frames) {
    const before = frame.disposalType === 3 ? canvas.slice() : undefined;
    drawPatch(canvas, width, height, frame);
    composited.push({ delay: frame.delay, pixels: canvas.slice() });
    if (frame.disposalType === 2) clearRect(canvas, width, height, frame.dims);
    else if (before) canvas.set(before);
  }
  return composited;
}

function drawPatch(canvas: Uint8ClampedArray, width: number, height: number, frame: GifPatchFrame) {
  const { left, top, width: patchWidth, height: patchHeight } = frame.dims;
  for (let y = 0; y < patchHeight; y += 1) {
    const canvasY = top + y;
    if (canvasY < 0 || canvasY >= height) continue;
    for (let x = 0; x < patchWidth; x += 1) {
      const canvasX = left + x;
      if (canvasX < 0 || canvasX >= width) continue;
      const source = (y * patchWidth + x) * 4;
      if ((frame.patch[source + 3] ?? 0) === 0) continue;
      canvas.set(frame.patch.subarray(source, source + 4), (canvasY * width + canvasX) * 4);
    }
  }
}

function clearRect(
  canvas: Uint8ClampedArray,
  width: number,
  height: number,
  dims: GifPatchFrame["dims"],
) {
  for (let y = Math.max(0, dims.top); y < Math.min(height, dims.top + dims.height); y += 1) {
    const start = (y * width + Math.max(0, dims.left)) * 4;
    const end = (y * width + Math.min(width, dims.left + dims.width)) * 4;
    canvas.fill(0, start, end);
  }
}
