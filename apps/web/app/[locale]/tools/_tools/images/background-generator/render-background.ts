import type { ReadonlyValue } from "../../../../../../lib/values";
import type {
  BackgroundDesign,
  GradientDesign,
  MeshDesign,
  NoiseDesign,
} from "./background-design";

import { canvasToBlob } from "../../../../../../lib/tools/images";
import {
  createDrawingCanvas,
  getDrawingContext,
  type DrawingCanvas,
  type DrawingContext,
} from "../generators-shared/drawing-canvas";
import { toSvgDataUri } from "../generators-shared/svg-data-uri";
import {
  createPatternSvg,
  createTurbulenceSvg,
  getLinearGradientLine,
  toTransparent,
} from "./background-css";
import { createGrainPixels, getGrainSize } from "./grain-noise";

export async function renderBackground<CanvasType extends DrawingCanvas>(
  canvas: ReadonlyValue<CanvasType>,
  design: BackgroundDesign,
  unit: number,
) {
  const context = getDrawingContext(canvas);
  const { width, height } = canvas;
  context.clearRect(0, 0, width, height);
  switch (design.mode) {
    case "mesh":
      drawMesh(context, design.mesh, width, height);
      return;
    case "gradient":
      drawGradient(context, design.gradient, width, height);
      return;
    case "pattern":
      await drawSvg(
        context,
        createPatternSvg(design.pattern, { width, height, unit }),
        width,
        height,
      );
      return;
    case "noise":
      if (design.noise.kind === "turbulence") {
        await drawSvg(
          context,
          createTurbulenceSvg(design.noise, width, height, unit),
          width,
          height,
        );
      } else {
        drawGrain(context, design.noise, width, height, unit);
      }
  }
}

function drawMesh<Context extends DrawingContext>(
  context: Context,
  mesh: MeshDesign,
  width: number,
  height: number,
): Context {
  context.fillStyle = mesh.base;
  context.fillRect(0, 0, width, height);
  for (const point of mesh.points) {
    const x = (point.x / 100) * width;
    const y = (point.y / 100) * height;
    const radiusX = Math.SQRT2 * Math.max(x, width - x, 1);
    const radiusY = Math.SQRT2 * Math.max(y, height - y, 1);
    const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, point.color);
    gradient.addColorStop(Math.min(1, mesh.spread / 100), toTransparent(point.color));
    context.save();
    context.translate(x, y);
    context.scale(radiusX, radiusY);
    context.fillStyle = gradient;
    context.fillRect(-x / radiusX, -y / radiusY, width / radiusX, height / radiusY);
    context.restore();
  }

  return context;
}

function drawGradient<Context extends DrawingContext>(
  context: Context,
  design: GradientDesign,
  width: number,
  height: number,
): Context {
  const stops = design.stops.toSorted(function byPosition(first, second) {
    return first.position - second.position;
  });
  context.save();
  let gradient: CanvasGradient;
  if (design.kind === "linear") {
    const line = getLinearGradientLine(design.angle, width, height);
    gradient = context.createLinearGradient(line.x0, line.y0, line.x1, line.y1);
  } else if (design.kind === "radial-circle") {
    const radius = Math.hypot(width / 2, height / 2);
    gradient = context.createRadialGradient(
      width / 2,
      height / 2,
      0,
      width / 2,
      height / 2,
      radius,
    );
  } else {
    context.translate(width / 2, height / 2);
    context.scale((Math.SQRT2 * width) / 2, (Math.SQRT2 * height) / 2);
    gradient = context.createRadialGradient(0, 0, 0, 0, 0, 1);
  }
  for (const stop of stops) {
    gradient.addColorStop(Math.min(1, Math.max(0, stop.position / 100)), stop.color);
  }
  context.fillStyle = gradient;
  if (design.kind === "radial-ellipse") context.fillRect(-1, -1, 2, 2);
  else context.fillRect(0, 0, width, height);
  context.restore();

  return context;
}

function drawGrain<Context extends DrawingContext>(
  context: Context,
  noise: NoiseDesign,
  width: number,
  height: number,
  unit: number,
): Context {
  context.fillStyle = noise.base;
  context.fillRect(0, 0, width, height);
  const grain = Math.max(unit, getGrainSize(noise.frequency) * unit);
  const grainWidth = Math.max(1, Math.ceil(width / grain));
  const grainHeight = Math.max(1, Math.ceil(height / grain));
  const tile = createDrawingCanvas(grainWidth, grainHeight);
  getDrawingContext(tile).putImageData(
    new ImageData(createGrainPixels(noise, grainWidth, grainHeight), grainWidth, grainHeight),
    0,
    0,
  );
  context.imageSmoothingEnabled = false;
  context.drawImage(tile, 0, 0, grainWidth * grain, grainHeight * grain);
  context.imageSmoothingEnabled = true;

  return context;
}

function drawSvg<ContextType extends DrawingContext>(
  context: ReadonlyValue<ContextType>,
  svg: string,
  width: number,
  height: number,
) {
  return new Promise<void>(function drawImage(resolve, reject) {
    const image = new Image();
    image.addEventListener("load", function paint() {
      context.drawImage(image, 0, 0, width, height);
      resolve();
    });
    image.addEventListener("error", function fail() {
      reject(new Error("The SVG could not be drawn."));
    });
    image.src = toSvgDataUri(svg);
  });
}

export async function createGrainCss(noise: NoiseDesign) {
  const grain = getGrainSize(noise.frequency);
  const tileSize = 128;
  const small = Math.ceil(tileSize / grain);
  const source = createDrawingCanvas(small, small);
  getDrawingContext(source).putImageData(
    new ImageData(createGrainPixels(noise, small, small), small, small),
    0,
    0,
  );
  const tile = createDrawingCanvas(small * grain, small * grain);
  const context = getDrawingContext(tile);
  context.imageSmoothingEnabled = false;
  context.drawImage(source, 0, 0, small * grain, small * grain);
  const blob = await canvasToBlob(tile, "image/png");
  const dataUri = await new Promise<string>(function readBlob(resolve, reject) {
    const reader = new FileReader();
    reader.addEventListener("load", function finish() {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Failed to read image"));
    });
    reader.addEventListener("error", function fail() {
      reject(reader.error ?? new Error("The tile could not be read."));
    });
    reader.readAsDataURL(blob);
  });
  return `background-color: ${noise.base};\nbackground-image: url("${dataUri}");\nbackground-size: ${small * grain}px ${small * grain}px;`;
}
