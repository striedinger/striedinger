import type { Point, Size } from "./geometry";

export const textFontIds = [
  "system",
  "impact",
  "helvetica",
  "georgia",
  "times",
  "courier",
  "trebuchet",
  "verdana",
  "rounded",
  "monospace",
] as const;

export type TextFontId = (typeof textFontIds)[number];

/** Font stacks built from fonts installed with common operating systems. */
const textFontStacks: Readonly<Record<TextFontId, string>> = {
  system: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  impact: "Impact, Haettenschweiler, 'Arial Narrow Bold', 'Anton', sans-serif",
  helvetica: "'Helvetica Neue', Helvetica, Arial, sans-serif",
  georgia: "Georgia, 'Times New Roman', serif",
  times: "'Times New Roman', Times, serif",
  courier: "'Courier New', Courier, monospace",
  trebuchet: "'Trebuchet MS', 'Lucida Grande', sans-serif",
  verdana: "Verdana, Geneva, sans-serif",
  rounded: "ui-rounded, 'SF Pro Rounded', 'Arial Rounded MT Bold', system-ui, sans-serif",
  monospace: "ui-monospace, Menlo, Consolas, monospace",
};

export type TextAlignment = "left" | "center" | "right";

export interface TextStyle {
  align: TextAlignment;
  bold: boolean;
  color: string;
  fontId: TextFontId;
  outlineColor: string;
  /** The outline's thickness as a percentage of the font size; 0 draws none. */
  outlineWidth: number;
  shadow: boolean;
}

/** Text placed on an image, positioned and sized relative to the image so it survives resizing. */
export interface TextLayer extends TextStyle {
  id: string;
  /** Degrees clockwise. */
  rotation: number;
  /** The font size as a percentage of the image width. */
  size: number;
  text: string;
  /** The center, from 0 to 1 across the image. */
  x: number;
  /** The center, from 0 to 1 down the image. */
  y: number;
}

const lineHeight = 1.15;

export function createTextLayer(text: string, overrides: Partial<TextLayer> = {}): TextLayer {
  return {
    id: crypto.randomUUID(),
    text,
    x: 0.5,
    y: 0.5,
    size: 8,
    rotation: 0,
    align: "center",
    bold: true,
    color: "#ffffff",
    fontId: "system",
    outlineColor: "#000000",
    outlineWidth: 8,
    shadow: false,
    ...overrides,
  };
}

/** A CSS font shorthand for a style at a size in pixels. */
export function buildFont(style: Pick<TextStyle, "bold" | "fontId">, sizePixels: number) {
  return `${style.bold ? 700 : 400} ${sizePixels}px ${textFontStacks[style.fontId]}`;
}

type Context2d = CanvasRenderingContext2D;

/** The pixel size of text lines in a style, including the outline. */
export function measureTextLines(
  context: Context2d,
  lines: readonly string[],
  style: TextStyle,
  sizePixels: number,
): Size {
  context.font = buildFont(style, sizePixels);
  const widest = Math.max(
    0,
    ...lines.map(function measureLine(line) {
      return context.measureText(line).width;
    }),
  );
  const outline = (style.outlineWidth / 100) * sizePixels * 2;
  return {
    width: widest + outline,
    height: lines.length * sizePixels * lineHeight + outline,
  };
}

/** Draws lines of text centered on a point, with the style's outline and shadow. */
export function drawTextLines(
  context: Context2d,
  lines: readonly string[],
  center: Point,
  style: TextStyle,
  sizePixels: number,
  rotationDegrees = 0,
) {
  if (sizePixels <= 0) return;
  context.save();
  context.translate(center.x, center.y);
  context.rotate((rotationDegrees * Math.PI) / 180);
  context.font = buildFont(style, sizePixels);
  context.textBaseline = "middle";
  context.textAlign = style.align;
  context.lineJoin = "round";
  context.miterLimit = 2;
  const blockWidth = Math.max(
    0,
    ...lines.map(function measureLine(line) {
      return context.measureText(line).width;
    }),
  );
  const x = style.align === "left" ? -blockWidth / 2 : style.align === "right" ? blockWidth / 2 : 0;
  const outline = (style.outlineWidth / 100) * sizePixels * 2;
  for (const [index, line] of lines.entries()) {
    const y = (index - (lines.length - 1) / 2) * sizePixels * lineHeight;
    if (style.shadow) {
      context.shadowColor = "rgb(0 0 0 / 0.55)";
      context.shadowBlur = sizePixels * 0.18;
      context.shadowOffsetY = sizePixels * 0.06;
    }
    if (outline > 0) {
      context.strokeStyle = style.outlineColor;
      context.lineWidth = outline;
      context.strokeText(line, x, y);
      context.shadowColor = "transparent";
    }
    context.fillStyle = style.color;
    context.fillText(line, x, y);
    context.shadowColor = "transparent";
  }
  context.restore();
}

export function splitTextLines(text: string) {
  return text.split(/\r?\n/);
}

/** Draws a text layer onto a canvas of the given size. */
export function drawTextLayer(context: Context2d, layer: TextLayer, canvasSize: Size) {
  if (!layer.text.trim()) return;
  drawTextLines(
    context,
    splitTextLines(layer.text),
    { x: layer.x * canvasSize.width, y: layer.y * canvasSize.height },
    layer,
    (layer.size / 100) * canvasSize.width,
    layer.rotation,
  );
}

let measuringContext: Context2d | undefined;

/** The size of a text layer as fractions of the image it sits on, for its drag handle. */
export function measureTextLayerBox(layer: TextLayer, canvasSize: Size): Size {
  measuringContext ??= document.createElement("canvas").getContext("2d") ?? undefined;
  if (!measuringContext) return { width: 0.2, height: 0.1 };
  const size = measureTextLines(
    measuringContext,
    splitTextLines(layer.text || " "),
    layer,
    (layer.size / 100) * canvasSize.width,
  );
  return {
    width: Math.max(0.04, size.width / canvasSize.width),
    height: Math.max(0.04, size.height / canvasSize.height),
  };
}
