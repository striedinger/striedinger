import type { Rect, Size } from "../editing-kit/geometry";
import type { FrameSettings } from "./frame-layout";

import { createCanvas, getContext2d } from "../editing-kit/canvas";
import { parseHexColor } from "../editing-kit/pixel-ops";
import { layoutFrame } from "./frame-layout";

function traceRoundedRect(context: CanvasRenderingContext2D, rect: Rect, radius: number) {
  context.beginPath();
  context.roundRect(
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    Math.min(radius, rect.width / 2, rect.height / 2),
  );
}

/**
 * Draws an image framed with padding, a border, rounded corners or a circle, and a shadow.
 * `image` may be a smaller copy of the full-resolution `source`; `scale` sizes the output.
 */
export function renderFrame(
  image: CanvasImageSource & Size,
  source: Size,
  settings: FrameSettings,
  scale: number,
) {
  const layout = layoutFrame(source, settings);
  const canvas = createCanvas(layout.canvas.width * scale, layout.canvas.height * scale);
  const context = getContext2d(canvas);
  context.scale(canvas.width / layout.canvas.width, canvas.height / layout.canvas.height);
  context.imageSmoothingQuality = "high";
  if (!settings.transparentBackground) {
    context.fillStyle = settings.background;
    context.fillRect(0, 0, layout.canvas.width, layout.canvas.height);
  }
  if (layout.shadow) {
    const { red, green, blue } = parseHexColor(settings.shadowColor);
    const away = layout.canvas.width * 2;
    context.save();
    context.shadowColor = `rgb(${red} ${green} ${blue} / ${settings.shadowOpacity / 100})`;
    context.shadowBlur = layout.shadow.blur * scale;
    context.shadowOffsetX = (layout.shadow.offsetX + away) * scale;
    context.shadowOffsetY = layout.shadow.offsetY * scale;
    context.fillStyle = "#000000";
    traceRoundedRect(context, { ...layout.outer, x: layout.outer.x - away }, layout.outerRadius);
    context.fill();
    context.restore();
  }
  if (settings.borderWidth > 0) {
    context.fillStyle = settings.borderColor;
    traceRoundedRect(context, layout.outer, layout.outerRadius);
    context.fill();
  }
  context.save();
  traceRoundedRect(context, layout.photo, layout.photoRadius);
  context.clip();
  const imageScale = image.width / source.width;
  context.drawImage(
    image,
    layout.sourceCrop.x * imageScale,
    layout.sourceCrop.y * imageScale,
    layout.sourceCrop.width * imageScale,
    layout.sourceCrop.height * imageScale,
    layout.photo.x,
    layout.photo.y,
    layout.photo.width,
    layout.photo.height,
  );
  context.restore();
  return canvas;
}
