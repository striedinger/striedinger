import type { Size } from "../editing-kit/geometry";
import type { TextStyle } from "../editing-kit/text-layers";
import type { ImageTextState } from "./image-text-state";

import { createCanvas, getContext2d } from "../editing-kit/canvas";
import { buildFont, drawTextLayer, drawTextLines } from "../editing-kit/text-layers";
import { layoutCaptionBar, layoutMemeText, memeOutlineWidth } from "./image-text-state";

function createMeasure(
  context: CanvasRenderingContext2D,
  style: Pick<TextStyle, "bold" | "fontId">,
) {
  return function measure(text: string, size: number) {
    context.font = buildFont(style, size);
    return context.measureText(text).width;
  };
}

/**
 * Draws an image with its meme text, caption bar, or text layers. `image` may be a smaller copy
 * of the full-resolution `source`; `scale` is the output's size relative to full resolution.
 */
export function renderImageText(
  image: CanvasImageSource,
  source: Size,
  state: ImageTextState,
  scale: number,
) {
  const size = {
    width: Math.round(source.width * scale),
    height: Math.round(source.height * scale),
  };
  const measuring = getContext2d(createCanvas(1, 1));

  if (state.mode === "caption") {
    const { caption } = state;
    const measure = createMeasure(measuring, caption);
    const bar = layoutCaptionBar(caption, size, measure);
    const barHeight = bar?.height ?? 0;
    const canvas = createCanvas(size.width, size.height + barHeight);
    const context = getContext2d(canvas);
    const imageTop = caption.position === "top" ? barHeight : 0;
    context.drawImage(image, 0, imageTop, size.width, size.height);
    if (bar) {
      const barTop = caption.position === "top" ? 0 : size.height;
      context.fillStyle = caption.barColor;
      context.fillRect(0, barTop, size.width, bar.height);
      const widest = Math.max(
        0,
        ...bar.lines.map(function measureLine(line) {
          return measure(line, bar.size);
        }),
      );
      const centerX =
        caption.align === "left"
          ? bar.padding + widest / 2
          : caption.align === "right"
            ? size.width - bar.padding - widest / 2
            : size.width / 2;
      drawTextLines(
        context,
        bar.lines,
        { x: centerX, y: barTop + bar.height / 2 },
        { ...caption, outlineColor: caption.color, outlineWidth: 0, shadow: false },
        bar.size,
      );
    }
    return canvas;
  }

  const canvas = createCanvas(size.width, size.height);
  const context = getContext2d(canvas);
  context.drawImage(image, 0, 0, size.width, size.height);

  if (state.mode === "meme") {
    const { meme } = state;
    const style: TextStyle = {
      align: "center",
      bold: meme.fontId !== "impact",
      color: meme.color,
      fontId: meme.fontId,
      outlineColor: meme.outlineColor,
      outlineWidth: memeOutlineWidth,
      shadow: false,
    };
    const measure = createMeasure(measuring, style);
    for (const [text, edge] of [
      [meme.top, "top"],
      [meme.bottom, "bottom"],
    ] as const) {
      const layout = layoutMemeText(text, edge, meme, size, measure);
      if (layout) {
        drawTextLines(
          context,
          layout.lines,
          { x: size.width / 2, y: layout.centerY },
          style,
          layout.size,
        );
      }
    }
    return canvas;
  }

  for (const layer of state.layers) drawTextLayer(context, layer, size);
  return canvas;
}
