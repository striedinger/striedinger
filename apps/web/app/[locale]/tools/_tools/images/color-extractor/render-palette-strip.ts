import type { PaletteColor } from "./extract-palette";

import { canvasToBlob } from "../../../../../../lib/tools/images";
import { formatHexColor, getReadableTextColor } from "../generators-shared/color-math";
import { createDrawingCanvas, getDrawingContext } from "../generators-shared/drawing-canvas";

const swatchWidth = 200;
const stripHeight = 240;

/** Draws the palette as a PNG of equal swatches, each labeled with its hex value. */
export function renderPaletteStrip(palette: readonly PaletteColor[]) {
  const canvas = createDrawingCanvas(swatchWidth * palette.length, stripHeight);
  const context = getDrawingContext(canvas);
  context.font = "600 22px ui-monospace, SFMono-Regular, Menlo, monospace";
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  for (const [index, entry] of palette.entries()) {
    const hex = formatHexColor(entry.color);
    context.fillStyle = hex;
    context.fillRect(index * swatchWidth, 0, swatchWidth, stripHeight);
    context.fillStyle = getReadableTextColor(entry.color);
    context.fillText(hex.toUpperCase(), index * swatchWidth + swatchWidth / 2, stripHeight - 24);
  }
  return canvasToBlob(canvas, "image/png");
}
