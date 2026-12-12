export interface GifPatchFrame {
  readonly delay: number;
  readonly dims: {
    readonly height: number;
    readonly left: number;
    readonly top: number;
    readonly width: number;
  };
  readonly disposalType: number;
  readonly patch: Readonly<Uint8ClampedArray>;
}

export interface CompositedFrame {
  readonly frameNumber: number;
  readonly delay: number;
  readonly pixels: Readonly<Uint8ClampedArray>;
}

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
    composited.push({
      frameNumber: composited.length + 1,
      delay: frame.delay,
      pixels: canvas.slice(),
    });
    if (frame.disposalType === 2) clearRect(canvas, width, height, frame.dims);
    else if (before) canvas.set(before);
  }
  return composited;
}

function drawPatch(
  canvas: Readonly<Uint8ClampedArray>,
  width: number,
  height: number,
  frame: GifPatchFrame,
) {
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
  canvas: Readonly<Uint8ClampedArray>,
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
