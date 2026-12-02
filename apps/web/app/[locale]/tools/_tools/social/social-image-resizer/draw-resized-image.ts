import { drawBlurredImage, placeImage } from "../shared/image-placement";

type FrameFit = "cover" | "contain";
type ContainFill = "blur" | "color";

export interface FrameSettings {
  fill: ContainFill;
  fillColor: string;
  fit: FrameFit;
  focusX: number;
  focusY: number;
  zoom: number;
}

export interface ImageSize {
  height: number;
  width: number;
}

/** Draws a photo into a platform frame: cropped around the focus, or whole over a fill. */
export function drawFramedImage(
  context: CanvasRenderingContext2D,
  image: CanvasImageSource & ImageSize,
  frame: ImageSize,
  settings: FrameSettings,
) {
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
}

export interface ProfileSettings {
  backgroundColor: string;
  focusX: number;
  focusY: number;
  ringColor: string;
  /** The ring's thickness as a fraction of the picture's size. */
  ringWidth: number;
  shape: "circle" | "square";
  transparent: boolean;
  zoom: number;
}

interface ProfileLayout {
  center: number;
  photoRadius: number;
  ringRadius: number;
  ringThickness: number;
}

/** Where the photo and ring sit in a square profile picture of the given size. */
export function getProfileLayout(size: number, ringWidth: number): ProfileLayout {
  const center = size / 2;
  const ringThickness = Math.max(0, Math.min(0.2, ringWidth)) * size;
  return {
    center,
    ringThickness,
    ringRadius: center - ringThickness / 2,
    photoRadius: center - ringThickness,
  };
}

/** Draws a square or round profile picture, leaving the corners transparent when asked. */
export function drawProfilePicture(
  context: CanvasRenderingContext2D,
  image: CanvasImageSource & ImageSize,
  size: number,
  settings: ProfileSettings,
) {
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
}
