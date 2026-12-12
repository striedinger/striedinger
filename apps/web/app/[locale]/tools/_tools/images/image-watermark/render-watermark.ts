import type { ReadonlyValue } from "../../../../../../lib/values";
import type { Size } from "../editing-kit/geometry";
import type { TextStyle } from "../editing-kit/text-layers";
import type { WatermarkSettings } from "./watermark-layout";

import { createCanvas, getContext2d } from "../editing-kit/canvas";
import { drawTextLines, measureTextLines, splitTextLines } from "../editing-kit/text-layers";
import { getWatermarkCenters } from "./watermark-layout";

export function renderWatermark<ImageType extends CanvasImageSource>(
  image: ReadonlyValue<ImageType>,
  source: Size,
  settings: WatermarkSettings,
  scale: number,
) {
  const canvas = createCanvas(source.width * scale, source.height * scale);
  const context = getContext2d(canvas);
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  if (!settings.text.trim()) return canvas;
  const style: TextStyle = {
    align: "center",
    bold: settings.bold,
    color: settings.color,
    fontId: settings.fontId,
    outlineColor: settings.color,
    outlineWidth: 0,
    shadow: settings.shadow,
  };
  const lines = splitTextLines(settings.text);
  const size = (settings.size / 100) * canvas.width;
  const textBox = measureTextLines(context, lines, style, size);
  context.globalAlpha = settings.opacity / 100;
  for (const center of getWatermarkCenters(canvas, textBox, settings)) {
    drawTextLines(context, lines, center, style, size, settings.rotation);
  }
  context.globalAlpha = 1;
  return canvas;
}
