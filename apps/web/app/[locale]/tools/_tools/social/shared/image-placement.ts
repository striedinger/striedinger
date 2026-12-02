export interface Placement {
  height: number;
  width: number;
  x: number;
  y: number;
}

/**
 * Where to draw an image in a frame. `cover` fills the frame and crops the overflow, `contain`
 * fits the whole image. The focus, from 0 to 1 on each axis, picks which part stays in view
 * (or where a contained image sits), and zoom scales up from the fitted size.
 */
export function placeImage(
  imageWidth: number,
  imageHeight: number,
  frameWidth: number,
  frameHeight: number,
  fit: "cover" | "contain",
  focusX = 0.5,
  focusY = 0.5,
  zoom = 1,
): Placement {
  const fitScale =
    fit === "cover"
      ? Math.max(frameWidth / imageWidth, frameHeight / imageHeight)
      : Math.min(frameWidth / imageWidth, frameHeight / imageHeight);
  const scale = fitScale * Math.max(1, zoom);
  const width = imageWidth * scale;
  const height = imageHeight * scale;
  return {
    width,
    height,
    x: (frameWidth - width) * clamp01(focusX),
    y: (frameHeight - height) * clamp01(focusY),
  };
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value));
}

/** Draws a blurred copy of an image by scaling it down and back up, which every browser supports. */
export function drawBlurredImage(
  context: CanvasRenderingContext2D,
  image: CanvasImageSource,
  placement: Placement,
  blur: number,
) {
  if (blur <= 0) {
    context.drawImage(image, placement.x, placement.y, placement.width, placement.height);
    return;
  }
  const factor = Math.max(1, blur / 2);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(placement.width / factor));
  canvas.height = Math.max(1, Math.round(placement.height / factor));
  const small = canvas.getContext("2d");
  if (!small) return;
  small.imageSmoothingQuality = "high";
  small.drawImage(image, 0, 0, canvas.width, canvas.height);
  context.save();
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(canvas, placement.x, placement.y, placement.width, placement.height);
  context.restore();
}
