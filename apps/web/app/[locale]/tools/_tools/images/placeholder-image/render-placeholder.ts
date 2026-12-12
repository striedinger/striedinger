import type { CanvasImageType } from "../../../../../../lib/tools/images";
import type { ReadonlyValue } from "../../../../../../lib/values";

import { canvasToBlob } from "../../../../../../lib/tools/images";
import {
  createDrawingCanvas,
  getDrawingContext,
  type DrawingCanvas,
} from "../generators-shared/drawing-canvas";
import { toSvgDataUri } from "../generators-shared/svg-data-uri";
import {
  createPlaceholderSvg,
  getAutoFontSize,
  resolvePlaceholderText,
  type PlaceholderDesign,
} from "./placeholder-design";

export type PlaceholderFormat = "png" | "jpeg" | "webp" | "svg";

const canvasTypes: Readonly<Record<Exclude<PlaceholderFormat, "svg">, CanvasImageType>> = {
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

export function paintPlaceholder<CanvasType extends DrawingCanvas>(
  canvas: ReadonlyValue<CanvasType>,
  design: PlaceholderDesign,
) {
  const context = getDrawingContext(canvas);
  const text = resolvePlaceholderText(design);
  const fontSize =
    design.fontSize > 0 ? design.fontSize : getAutoFontSize(design.width, design.height, text);
  context.fillStyle = design.background;
  context.fillRect(0, 0, design.width, design.height);
  context.fillStyle = design.textColor;
  context.font = `600 ${fontSize}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, design.width / 2, design.height / 2);
}

export function renderPlaceholder(design: PlaceholderDesign, format: PlaceholderFormat) {
  if (format === "svg") return new Blob([createPlaceholderSvg(design)], { type: "image/svg+xml" });
  const canvas = createDrawingCanvas(design.width, design.height);
  paintPlaceholder(canvas, design);
  return canvasToBlob(canvas, canvasTypes[format], 0.9);
}

export async function createPlaceholderDataUri(
  design: PlaceholderDesign,
  format: PlaceholderFormat,
) {
  if (format === "svg") return toSvgDataUri(createPlaceholderSvg(design));
  const blob = await renderPlaceholder(design, format);
  return new Promise<string>(function readBlob(resolve, reject) {
    const reader = new FileReader();
    reader.addEventListener("load", function finishReading() {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Failed to read image"));
    });
    reader.addEventListener("error", function failReading() {
      reject(reader.error ?? new Error("The image could not be read."));
    });
    reader.readAsDataURL(blob);
  });
}
