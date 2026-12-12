import type { CompositedFrame } from "./composite-gif-frames";

import { processBatch } from "../../../../../../lib/batch";
import { createZip } from "../../../../../../lib/tools/create-zip";
import { canvasToBlob } from "../../../../../../lib/tools/images";
import { createDrawingCanvas, getDrawingContext } from "../generators-shared/drawing-canvas";

function toImageData(frame: CompositedFrame, width: number, height: number) {
  return new ImageData(new Uint8ClampedArray(frame.pixels), width, height);
}

export async function createFramesZip(
  frames: readonly CompositedFrame[],
  width: number,
  height: number,
  baseName: string,
) {
  const canvas = createDrawingCanvas(width, height);
  const context = getDrawingContext(canvas);
  const digits = String(frames.length).length;
  const entries = [];
  for await (const [index, frame] of processBatch(frames.entries())) {
    context.putImageData(toImageData(frame, width, height), 0, 0);

    const data = await canvasToBlob(canvas, "image/png");
    entries.push({ name: `${baseName}-${String(index + 1).padStart(digits, "0")}.png`, data });
  }
  return createZip(entries);
}

export function createFrameSheet(
  frames: readonly CompositedFrame[],
  width: number,
  height: number,
  columns: number,
) {
  const columnCount = Math.max(1, Math.min(columns, frames.length));
  const rows = Math.ceil(frames.length / columnCount);
  const sheet = createDrawingCanvas(width * columnCount, height * rows);
  const context = getDrawingContext(sheet);
  for (const [index, frame] of frames.entries()) {
    context.putImageData(
      toImageData(frame, width, height),
      (index % columnCount) * width,
      Math.floor(index / columnCount) * height,
    );
  }
  return canvasToBlob(sheet, "image/png");
}
