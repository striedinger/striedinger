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
  readonly align: TextAlignment;
  readonly bold: boolean;
  readonly color: string;
  readonly fontId: TextFontId;
  readonly outlineColor: string;
  readonly outlineWidth: number;
  readonly shadow: boolean;
}

export interface TextLayer extends TextStyle {
  readonly id: string;
  readonly rotation: number;
  readonly size: number;
  readonly text: string;
  readonly x: number;
  readonly y: number;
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

export function buildFont(style: Pick<TextStyle, "bold" | "fontId">, sizePixels: number) {
  return `${style.bold ? 700 : 400} ${sizePixels}px ${textFontStacks[style.fontId]}`;
}

type Context2d = CanvasRenderingContext2D;

export function measureTextLines<Context extends Context2d>(
  context: Readonly<Context>,
  lines: readonly string[],
  style: TextStyle,
  sizePixels: number,
): Size {
  Object.assign(context, { font: buildFont(style, sizePixels) });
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

export function drawTextLines<Context extends Context2d>(
  context: Context,
  lines: readonly string[],
  center: Point,
  style: TextStyle,
  sizePixels: number,
  rotationDegrees = 0,
): Context {
  if (sizePixels <= 0) return context;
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

  return context;
}

export function splitTextLines(text: string) {
  return text.split(/\r?\n/u);
}

export function drawTextLayer<ContextType extends Context2d>(
  context: Readonly<ContextType>,
  layer: TextLayer,
  canvasSize: Size,
) {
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
