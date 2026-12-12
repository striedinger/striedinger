import type { DrawingContext } from "../batch-shared/drawing-canvas";
import type { Annotation, StudioScene } from "./studio-scene";

import {
  createDrawingCanvas,
  drawImageHighQuality,
  getDrawingContext,
} from "../batch-shared/drawing-canvas";
import { getGradientLine, type Rectangle, type StudioLayout } from "./studio-layout";

const systemFont = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

const chromeColors = {
  dark: { bar: "#2c2c2e", field: "#1c1c1e", line: "#3a3a3c", text: "#ebebf5" },
  light: { bar: "#f2f2f7", field: "#e3e3e8", line: "#d1d1d6", text: "#3c3c43" },
} as const;

function roundedRectangle(
  context: Readonly<
    Pick<DrawingContext, "beginPath" | "roundRect" | "lineTo" | "moveTo" | "closePath" | "fill">
  >,
  rectangle: Rectangle,
  radius: Readonly<number | number[]>,
) {
  context.beginPath();
  context.roundRect(rectangle.x, rectangle.y, rectangle.width, rectangle.height, radius);
}

function paintBackground<Context extends DrawingContext>(
  context: Context,
  layout: StudioLayout,
  scene: StudioScene,
): Context {
  const { background } = scene;
  if (background.kind === "transparent") return context;
  if (background.kind === "solid") {
    context.fillStyle = background.color;
  } else {
    const line = getGradientLine(layout.width, layout.height, background.angle);
    const gradient = context.createLinearGradient(line.startX, line.startY, line.endX, line.endY);
    gradient.addColorStop(0, background.colors[0]);
    gradient.addColorStop(1, background.colors[1]);
    context.fillStyle = gradient;
  }
  context.fillRect(0, 0, layout.width, layout.height);

  return context;
}

function drawTrafficLights<Context extends DrawingContext>(
  context: Context,
  centerY: number,
  startX: number,
  unit: number,
): Context {
  const colors = ["#ff5f57", "#febc2e", "#28c840"];
  for (const [index, color] of colors.entries()) {
    context.beginPath();
    context.arc(startX + index * 20 * unit, centerY, 6 * unit, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
  }

  return context;
}

function drawCenteredText<Context extends DrawingContext>(
  context: Context,
  text: string,
  centerX: number,
  centerY: number,
  maxWidth: number,
): Context {
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, centerX, centerY, maxWidth);

  return context;
}

function drawWindowChrome<Context extends DrawingContext>(
  context: Context,
  layout: StudioLayout,
  scene: StudioScene,
  frameX: number,
  frameY: number,
): Context {
  const { frame, unit } = layout;
  const colors = chromeColors[scene.frameTheme];
  const bar = { x: frameX, y: frameY, width: frame.width, height: frame.titleBarHeight };
  context.fillStyle = colors.bar;
  roundedRectangle(context, bar, [frame.bodyRadius, frame.bodyRadius, 0, 0]);
  context.fill();
  context.fillStyle = colors.line;
  context.fillRect(bar.x, bar.y + bar.height - unit, bar.width, unit);
  const centerY = bar.y + bar.height / 2;

  if (scene.frame === "windows") {
    context.fillStyle = colors.text;
    context.font = `${12 * unit}px ${systemFont}`;
    context.textAlign = "left";
    context.textBaseline = "middle";
    context.fillText(scene.title, bar.x + 16 * unit, centerY, bar.width - 200 * unit);
    context.strokeStyle = colors.text;
    context.lineWidth = Math.max(1, unit);
    const glyph = 5 * unit;
    const closeX = bar.x + bar.width - 23 * unit;
    const maximizeX = closeX - 46 * unit;
    const minimizeX = maximizeX - 46 * unit;
    context.beginPath();
    context.moveTo(minimizeX - glyph, centerY);
    context.lineTo(minimizeX + glyph, centerY);
    context.rect(maximizeX - glyph, centerY - glyph, glyph * 2, glyph * 2);
    context.moveTo(closeX - glyph, centerY - glyph);
    context.lineTo(closeX + glyph, centerY + glyph);
    context.moveTo(closeX + glyph, centerY - glyph);
    context.lineTo(closeX - glyph, centerY + glyph);
    context.stroke();
    return context;
  }

  drawTrafficLights(context, centerY, bar.x + 20 * unit, unit);
  if (scene.frame === "browser") {
    const fieldWidth = Math.min(bar.width - 200 * unit, 640 * unit);
    const field = {
      x: bar.x + (bar.width - fieldWidth) / 2,
      y: centerY - 15 * unit,
      width: fieldWidth,
      height: 30 * unit,
    };
    context.fillStyle = colors.field;
    roundedRectangle(context, field, 9 * unit);
    context.fill();
    context.fillStyle = colors.text;
    context.font = `${13 * unit}px ${systemFont}`;
    drawCenteredText(
      context,
      scene.title,
      field.x + field.width / 2,
      centerY,
      field.width - 24 * unit,
    );
    return context;
  }
  context.fillStyle = colors.text;
  context.font = `600 ${13 * unit}px ${systemFont}`;
  drawCenteredText(context, scene.title, bar.x + bar.width / 2, centerY, bar.width - 160 * unit);

  return context;
}

function drawPhoneBody<Context extends DrawingContext>(
  context: Context,
  layout: StudioLayout,
  frameX: number,
  frameY: number,
): Context {
  const { frame } = layout;
  const body = { ...frame.body, x: frameX + frame.body.x, y: frameY + frame.body.y };
  const buttonWidth = frame.body.x;
  context.fillStyle = "#2c2c2e";
  for (const [offset, length, side] of [
    [0.16, 0.05, 0],
    [0.24, 0.09, 0],
    [0.35, 0.09, 0],
    [0.27, 0.14, 1],
  ] as const) {
    const x = side === 0 ? body.x - buttonWidth : body.x + body.width - buttonWidth * 0.1;
    roundedRectangle(
      context,
      {
        x,
        y: body.y + body.height * offset,
        width: buttonWidth * 1.1,
        height: body.height * length,
      },
      buttonWidth / 2,
    );
    context.fill();
  }
  context.fillStyle = "#1c1c1e";
  roundedRectangle(context, body, frame.bodyRadius);
  context.fill();
  context.strokeStyle = "#48484a";
  context.lineWidth = Math.max(2, frame.screen.width * 0.004);
  context.stroke();

  return context;
}

function drawPhoneCutout<Context extends DrawingContext>(
  context: Context,
  screen: Rectangle,
  cutout: StudioScene["phoneCutout"],
): Context {
  if (cutout === "island") {
    const width = screen.width * 0.3;
    const height = screen.width * 0.085;
    context.fillStyle = "#000000";
    roundedRectangle(
      context,
      {
        x: screen.x + (screen.width - width) / 2,
        y: screen.y + screen.width * 0.03,
        width,
        height,
      },
      height / 2,
    );
    context.fill();
  } else if (cutout === "notch") {
    const width = screen.width * 0.46;
    const height = screen.width * 0.075;
    context.fillStyle = "#1c1c1e";
    roundedRectangle(
      context,
      { x: screen.x + (screen.width - width) / 2, y: screen.y - 1, width, height: height + 1 },
      [0, 0, height * 0.6, height * 0.6],
    );
    context.fill();
  }

  return context;
}

function drawLaptop<Context extends DrawingContext>(
  context: Context,
  layout: StudioLayout,
  frameX: number,
  frameY: number,
): Context {
  const { frame } = layout;
  const lid = { ...frame.body, x: frameX + frame.body.x, y: frameY + frame.body.y };
  context.fillStyle = "#1c1c1e";
  roundedRectangle(context, lid, [frame.bodyRadius, frame.bodyRadius, 0, 0]);
  context.fill();
  context.strokeStyle = "#636366";
  context.lineWidth = Math.max(2, frame.screen.width * 0.002);
  context.stroke();
  context.beginPath();
  context.arc(
    lid.x + lid.width / 2,
    lid.y + frame.screen.y / 2,
    frame.screen.width * 0.004,
    0,
    Math.PI * 2,
  );
  context.fillStyle = "#3a3a3c";
  context.fill();
  if (!frame.base) return context;
  const base = { ...frame.base, x: frameX + frame.base.x, y: frameY + frame.base.y };
  const gradient = context.createLinearGradient(0, base.y, 0, base.y + base.height);
  gradient.addColorStop(0, "#e5e5ea");
  gradient.addColorStop(0.6, "#c7c7cc");
  gradient.addColorStop(1, "#8e8e93");
  context.fillStyle = gradient;
  roundedRectangle(context, base, [
    base.height * 0.15,
    base.height * 0.15,
    base.height,
    base.height,
  ]);
  context.fill();
  const notchWidth = frame.screen.width * 0.14;
  context.fillStyle = "#aeaeb2";
  roundedRectangle(
    context,
    {
      x: base.x + (base.width - notchWidth) / 2,
      y: base.y,
      width: notchWidth,
      height: base.height * 0.3,
    },
    [0, 0, base.height * 0.3, base.height * 0.3],
  );
  context.fill();

  return context;
}

function drawArrowHead(
  context: Readonly<
    Pick<DrawingContext, "beginPath" | "roundRect" | "lineTo" | "moveTo" | "closePath" | "fill">
  >,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  size: number,
) {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  context.beginPath();
  context.moveTo(toX, toY);
  context.lineTo(
    toX - size * Math.cos(angle - Math.PI / 7),
    toY - size * Math.sin(angle - Math.PI / 7),
  );
  context.lineTo(
    toX - size * Math.cos(angle + Math.PI / 7),
    toY - size * Math.sin(angle + Math.PI / 7),
  );
  context.closePath();
  context.fill();
}

function drawAnnotations<Context extends DrawingContext>(
  context: Context,
  annotations: readonly Annotation[],
  screen: Rectangle,
  unit: number,
): Context {
  const lineWidth = 5 * unit;
  context.lineCap = "round";
  context.lineJoin = "round";
  for (const annotation of annotations) {
    const x1 = screen.x + annotation.x1 * screen.width;
    const y1 = screen.y + annotation.y1 * screen.height;
    context.strokeStyle = annotation.color;
    context.fillStyle = annotation.color;
    context.lineWidth = lineWidth;
    if (annotation.kind === "text") {
      context.font = `700 ${32 * unit}px ${systemFont}`;
      context.textAlign = "left";
      context.textBaseline = "top";
      context.shadowColor = "rgba(0, 0, 0, 0.35)";
      context.shadowBlur = 6 * unit;
      context.fillText(annotation.text, x1, y1);
      context.shadowColor = "transparent";
      continue;
    }
    const x2 = screen.x + annotation.x2 * screen.width;
    const y2 = screen.y + annotation.y2 * screen.height;
    if (annotation.kind === "rectangle") {
      roundedRectangle(
        context,
        {
          x: Math.min(x1, x2),
          y: Math.min(y1, y2),
          width: Math.abs(x2 - x1),
          height: Math.abs(y2 - y1),
        },
        6 * unit,
      );
      context.stroke();
      continue;
    }
    const headSize = lineWidth * 4;
    const length = Math.hypot(x2 - x1, y2 - y1);
    const shorten = length > headSize ? headSize * 0.8 : 0;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2 - shorten * Math.cos(angle), y2 - shorten * Math.sin(angle));
    context.stroke();
    drawArrowHead(context, x1, y1, x2, y2, headSize);
  }

  return context;
}

export function renderStudio(
  screenshot: ImageBitmap,
  layout: StudioLayout,
  scene: StudioScene,
  scale: number,
) {
  const canvas = createDrawingCanvas(layout.width * scale, layout.height * scale);
  const context = getDrawingContext(canvas);
  context.scale(scale, scale);
  paintBackground(context, layout, scene);
  const { frame, frameX, frameY, unit } = layout;
  const body = { ...frame.body, x: frameX + frame.body.x, y: frameY + frame.body.y };
  const screen = { ...frame.screen, x: frameX + frame.screen.x, y: frameY + frame.screen.y };
  const strength = Math.min(100, Math.max(0, scene.shadow)) / 100;

  if (strength > 0) {
    context.save();
    context.shadowColor = `rgba(0, 0, 0, ${0.12 + strength * 0.38})`;
    context.shadowBlur = 80 * unit * strength;
    context.shadowOffsetY = 28 * unit * strength;
    context.fillStyle = scene.frame === "none" ? "#000000" : "#1c1c1e";
    roundedRectangle(
      context,
      scene.frame === "laptop" && frame.base
        ? { x: frameX + frame.base.x, y: body.y, width: frame.base.width, height: frame.height }
        : body,
      frame.bodyRadius,
    );
    context.fill();
    context.restore();
  }

  if (scene.frame === "phone") drawPhoneBody(context, layout, frameX, frameY);
  if (scene.frame === "laptop") drawLaptop(context, layout, frameX, frameY);

  context.save();
  roundedRectangle(context, screen, [
    frame.screenRadius.top,
    frame.screenRadius.top,
    frame.screenRadius.bottom,
    frame.screenRadius.bottom,
  ]);
  context.clip();
  drawImageHighQuality(
    context,
    screenshot,
    { x: 0, y: 0, width: screenshot.width, height: screenshot.height },
    screen,
  );
  context.restore();

  if (scene.frame === "phone") drawPhoneCutout(context, screen, scene.phoneCutout);
  if (frame.titleBarHeight > 0) drawWindowChrome(context, layout, scene, frameX, frameY);
  drawAnnotations(context, scene.annotations, screen, unit);
  return canvas;
}
