import type { ReadonlyValue } from "../../../../../../lib/values";

import { drawBlurredImage, placeImage } from "../shared/image-placement";

type FrameFit = "cover" | "contain";
type ContainFill = "blur" | "color";

export interface FrameSettings {
  readonly fill: ContainFill;
  readonly fillColor: string;
  readonly fit: FrameFit;
  readonly focusX: number;
  readonly focusY: number;
  readonly zoom: number;
}

export interface ImageSize {
  readonly height: number;
  readonly width: number;
}

export function drawFramedImage<
  ImageType extends CanvasImageSource & ImageSize,
  Context extends CanvasRenderingContext2D,
>(
  context: Context,
  image: ReadonlyValue<ImageType>,
  frame: ImageSize,
  settings: FrameSettings,
): Context {
  context.clearRect(0, 0, frame.width, frame.height);
  context.imageSmoothingQuality = "high";
  if (settings.fit === "contain") {
    if (settings.fill === "blur") {
      const backdrop = placeImage(image.width, image.height, frame.width, frame.height, "cover");
      drawBlurredImage(context, image, backdrop, Math.min(frame.width, frame.height) * 0.04);
    }
    context.fillStyle = settings.fill === "blur" ? "rgb(0 0 0 / 0.15)" : settings.fillColor;
    context.fillRect(0, 0, frame.width, frame.height);
  }
  const placement = placeImage(
    image.width,
    image.height,
    frame.width,
    frame.height,
    settings.fit,
    settings.focusX,
    settings.focusY,
    settings.zoom,
  );
  context.drawImage(image, placement.x, placement.y, placement.width, placement.height);

  return context;
}

export interface ProfileSettings {
  readonly backgroundColor: string;
  readonly focusX: number;
  readonly focusY: number;
  readonly ringColor: string;
  readonly ringWidth: number;
  readonly shape: "circle" | "square";
  readonly transparent: boolean;
  readonly zoom: number;
}

interface ProfileLayout {
  readonly center: number;
  readonly photoRadius: number;
  readonly ringRadius: number;
  readonly ringThickness: number;
}

function getProfileLayout(size: number, ringWidth: number): ProfileLayout {
  const center = size / 2;
  const ringThickness = Math.max(0, Math.min(0.2, ringWidth)) * size;
  return {
    center,
    ringThickness,
    ringRadius: center - ringThickness / 2,
    photoRadius: center - ringThickness,
  };
}

export function drawProfilePicture<
  ImageType extends CanvasImageSource & ImageSize,
  Context extends CanvasRenderingContext2D,
>(
  context: Context,
  image: ReadonlyValue<ImageType>,
  size: number,
  settings: ProfileSettings,
): Context {
  const layout = getProfileLayout(size, settings.ringWidth);
  const isCircle = settings.shape === "circle";
  context.clearRect(0, 0, size, size);
  context.imageSmoothingQuality = "high";

  if (!settings.transparent) {
    context.fillStyle = settings.backgroundColor;
    context.fillRect(0, 0, size, size);
  }

  const photoSize = layout.photoRadius * 2;
  const offset = layout.ringThickness;
  context.save();
  context.beginPath();
  if (isCircle) context.arc(layout.center, layout.center, layout.photoRadius, 0, Math.PI * 2);
  else context.rect(offset, offset, photoSize, photoSize);
  context.clip();
  if (settings.transparent) {
    context.fillStyle = settings.backgroundColor;
    context.fillRect(offset, offset, photoSize, photoSize);
  }
  const placement = placeImage(
    image.width,
    image.height,
    photoSize,
    photoSize,
    "cover",
    settings.focusX,
    settings.focusY,
    settings.zoom,
  );
  context.drawImage(
    image,
    offset + placement.x,
    offset + placement.y,
    placement.width,
    placement.height,
  );
  context.restore();

  if (layout.ringThickness > 0) {
    context.strokeStyle = settings.ringColor;
    context.lineWidth = layout.ringThickness;
    context.beginPath();
    if (isCircle) context.arc(layout.center, layout.center, layout.ringRadius, 0, Math.PI * 2);
    else {
      const inset = layout.ringThickness / 2;
      context.rect(inset, inset, size - layout.ringThickness, size - layout.ringThickness);
    }
    context.stroke();
  }

  return context;
}
