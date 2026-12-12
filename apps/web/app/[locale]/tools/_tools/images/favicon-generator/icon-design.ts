import type { ReadonlyValue } from "../../../../../../lib/values";
import type { IconFile } from "./favicon-files";

import {
  getDrawingContext,
  type DrawingCanvas,
  type DrawingContext,
} from "../generators-shared/drawing-canvas";
import { placeInBox } from "../generators-shared/fit-size";

export type IconShape = "square" | "rounded" | "circle";
export type IconFont = "system" | "serif" | "rounded" | "mono";

export interface IconDesign {
  readonly background: string;
  readonly bold: boolean;
  readonly font: IconFont;
  readonly padding: number;
  readonly shape: IconShape;
  readonly source: "image" | "text";
  readonly text: string;
  readonly textColor: string;
  readonly transparent: boolean;
}

export interface IconImage {
  readonly height: number;
  readonly image: CanvasImageSource;
  readonly svg?: Blob;
  readonly width: number;
}

const emojiFonts = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"';

const fontStacks: Readonly<Record<IconFont, string>> = {
  system: `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif, ${emojiFonts}`,
  serif: `ui-serif, Georgia, "Times New Roman", serif, ${emojiFonts}`,
  rounded: `ui-rounded, "SF Pro Rounded", system-ui, sans-serif, ${emojiFonts}`,
  mono: `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace, ${emojiFonts}`,
};

function traceShape<ContextType extends DrawingContext>(
  context: ReadonlyValue<ContextType>,
  size: number,
  shape: IconShape,
) {
  context.beginPath();
  if (shape === "circle") context.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  else if (shape === "rounded") context.roundRect(0, 0, size, size, size * 0.22);
  else context.rect(0, 0, size, size);
}

export function drawIcon<ImageType extends IconImage, CanvasType extends DrawingCanvas>(
  canvas: ReadonlyValue<CanvasType>,
  size: number,
  design: IconDesign,
  image: Readonly<ImageType> | undefined,
  kind: IconFile["kind"],
) {
  const context = getDrawingContext(canvas);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.save();
  const shape = kind === "standard" ? design.shape : "square";
  const filled = kind !== "standard" || !design.transparent;
  traceShape(context, size, shape);
  context.clip();
  if (filled) {
    context.fillStyle = design.transparent ? "#ffffff" : design.background;
    context.fillRect(0, 0, size, size);
  }
  const padding = kind === "maskable" ? Math.max(0.2, design.padding) : design.padding;
  const inset = size * padding;
  const box = size - inset * 2;
  if (design.source === "image" && image) {
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    const rect = placeInBox(image.width, image.height, box, box, "contain");
    context.drawImage(image.image, inset + rect.x, inset + rect.y, rect.width, rect.height);
  } else if (design.source === "text" && design.text.trim()) {
    drawText(context, size, box, design);
  }
  context.restore();
}

function drawText<Context extends DrawingContext>(
  context: Context,
  size: number,
  box: number,
  design: IconDesign,
): Context {
  const text = design.text.trim();
  const weight = design.bold ? 700 : 500;
  const family = fontStacks[design.font];
  let fontSize = box;
  context.font = `${weight} ${fontSize}px ${family}`;
  const metrics = context.measureText(text);
  const height = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent || fontSize;
  const scale = Math.min(box / Math.max(1, metrics.width), box / Math.max(1, height));
  fontSize *= scale;
  context.font = `${weight} ${fontSize}px ${family}`;
  const fitted = context.measureText(text);
  context.fillStyle = design.textColor;
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  const ascent = fitted.actualBoundingBoxAscent;
  const descent = fitted.actualBoundingBoxDescent;
  context.fillText(text, size / 2, size / 2 + (ascent - descent) / 2);

  return context;
}
