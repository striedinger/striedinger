import { canvasToBlob } from "../../../../../../lib/tools/images";

export interface TextImageStyle {
  bold?: boolean;
  /** A CSS color. */
  color: string;
  /** A CSS font family list. */
  fontFamily: string;
  /** In points. */
  fontSize: number;
  italic?: boolean;
  /** Line height as a multiple of the font size. */
  lineHeight?: number;
}

export interface TextImage {
  /** Distance from the image's bottom edge to the last line's baseline, in points. */
  baselineOffset: number;
  height: number;
  png: Uint8Array;
  width: number;
}

const pixelsPerPoint = 4;

/**
 * Draws text with the browser's fonts into a transparent PNG measured in points, for text the
 * standard PDF fonts cannot encode, such as Chinese, Japanese, Greek, or Cyrillic.
 */
export async function renderTextImage(text: string, style: TextImageStyle): Promise<TextImage> {
  const lines = text.split(/\r?\n/);
  const lineHeight = style.fontSize * (style.lineHeight ?? 1.2);
  const font = `${style.italic ? "italic " : ""}${style.bold ? "bold " : ""}${style.fontSize * pixelsPerPoint}px ${style.fontFamily}`;
  const measuringContext = createContext(1, 1);
  measuringContext.font = font;
  const widths = lines.map(function measureLine(line) {
    return measuringContext.measureText(line).width / pixelsPerPoint;
  });
  const descent = style.fontSize * 0.25;
  const width = Math.max(1, ...widths) + style.fontSize * 0.1;
  const height = lineHeight * (lines.length - 1) + style.fontSize + descent;
  const context = createContext(
    Math.ceil(width * pixelsPerPoint),
    Math.ceil(height * pixelsPerPoint),
  );
  context.font = font;
  context.fillStyle = style.color;
  context.textBaseline = "alphabetic";
  for (const [index, line] of lines.entries()) {
    const baseline = (style.fontSize + index * lineHeight) * pixelsPerPoint;
    context.fillText(line, 0, baseline);
  }
  const blob = await canvasToBlob(context.canvas, "image/png");
  return {
    baselineOffset: descent,
    height,
    png: new Uint8Array(await blob.arrayBuffer()),
    width,
  };
}

function createContext(width: number, height: number) {
  const canvas =
    typeof OffscreenCanvas === "undefined"
      ? Object.assign(document.createElement("canvas"), { height, width })
      : new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d") as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;
  if (!context) throw new Error("Canvas is unavailable in this browser.");
  return context;
}
