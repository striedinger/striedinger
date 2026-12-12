import type { AsciiArt } from "./ascii-art";

import {
  createDrawingCanvas,
  drawImageHighQuality,
  getDrawingContext,
} from "../batch-shared/drawing-canvas";
import { groupColorRuns } from "./ascii-art";

export function sampleImage(image: ImageBitmap, width: number, height: number) {
  const canvas = createDrawingCanvas(width, height);
  const context = getDrawingContext(canvas);
  drawImageHighQuality(
    context,
    image,
    { x: 0, y: 0, width: image.width, height: image.height },
    { x: 0, y: 0, width, height },
  );
  return context.getImageData(0, 0, width, height).data;
}

interface AsciiImageStyle {
  readonly background: string;
  readonly colored: boolean;
  readonly fontSize: number;
  readonly foreground: string;
}

const fontFamily = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "DejaVu Sans Mono", monospace';

export function renderAsciiImage<ArtType extends AsciiArt>(
  art: Readonly<ArtType>,
  style: AsciiImageStyle,
) {
  const padding = style.fontSize;
  const measuring = getDrawingContext(createDrawingCanvas(1, 1));
  measuring.font = `${style.fontSize}px ${fontFamily}`;
  const characterWidth = measuring.measureText("M").width;
  const columns = Math.max(
    1,
    ...art.lines.map(function countColumns(line: readonly unknown[]) {
      return line.length;
    }),
  );
  const canvas = createDrawingCanvas(
    Math.ceil(columns * characterWidth + padding * 2),
    Math.ceil(art.lines.length * style.fontSize + padding * 2),
  );
  const context = getDrawingContext(canvas);
  context.fillStyle = style.background;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.font = `${style.fontSize}px ${fontFamily}`;
  context.textBaseline = "top";
  for (const [row, line] of art.lines.entries()) {
    let column = 0;
    for (const run of groupColorRuns(line)) {
      context.fillStyle = style.colored ? run.color : style.foreground;
      for (const character of run.text) {
        if (character.trim() !== "") {
          context.fillText(
            character,
            padding + column * characterWidth,
            padding + row * style.fontSize,
          );
        }
        column += 1;
      }
    }
  }
  return canvas;
}
