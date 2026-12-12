export const studioFrames = ["none", "browser", "macos", "windows", "phone", "laptop"] as const;
export type StudioFrame = (typeof studioFrames)[number];

export const studioAspects = ["auto", "16:9", "1:1", "4:5", "og"] as const;
export type StudioAspect = (typeof studioAspects)[number];

export interface Rectangle {
  readonly height: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

interface Size {
  readonly height: number;
  readonly width: number;
}

interface FrameGeometry {
  readonly base: Rectangle | null;
  readonly body: Rectangle;
  readonly bodyRadius: number;
  readonly height: number;
  readonly screen: Rectangle;
  readonly screenRadius: { readonly bottom: number; readonly top: number };
  readonly titleBarHeight: number;
  readonly width: number;
}

export interface StudioLayoutOptions {
  readonly aspect: StudioAspect;
  readonly cornerRadius: number;
  readonly frame: StudioFrame;
  readonly padding: number;
  readonly scale: number;
}

export interface StudioLayout {
  readonly frame: FrameGeometry;
  readonly frameX: number;
  readonly frameY: number;
  readonly height: number;
  readonly outputScale: number;
  readonly unit: number;
  readonly width: number;
}

function getStudioUnit(screenshotWidth: number) {
  return Math.max(320, screenshotWidth) / 1280;
}

function getFrameGeometry(
  screenshot: Size,
  frame: StudioFrame,
  cornerRadius: number,
): FrameGeometry {
  const { width, height } = screenshot;
  const unit = getStudioUnit(width);
  const radius = Math.max(0, cornerRadius) * unit;

  if (frame === "phone") {
    const bezel = Math.round(width * 0.045);
    const buttonMargin = Math.round(width * 0.012);
    const screenRadius = Math.round(width * 0.11);
    const body = {
      x: buttonMargin,
      y: 0,
      width: width + bezel * 2,
      height: height + bezel * 2,
    };
    return {
      base: null,
      body,
      bodyRadius: screenRadius + bezel,
      height: body.height,
      screen: { x: buttonMargin + bezel, y: bezel, width, height },
      screenRadius: { bottom: screenRadius, top: screenRadius },
      titleBarHeight: 0,
      width: body.width + buttonMargin * 2,
    };
  }

  if (frame === "laptop") {
    const side = Math.round(width * 0.03);
    const top = Math.round(width * 0.04);
    const bottom = Math.round(width * 0.05);
    const overhang = Math.round(width * 0.08);
    const baseHeight = Math.round(width * 0.035);
    const lid = { x: overhang, y: 0, width: width + side * 2, height: height + top + bottom };
    return {
      base: { x: 0, y: lid.height, width: lid.width + overhang * 2, height: baseHeight },
      body: lid,
      bodyRadius: Math.round(width * 0.025),
      height: lid.height + baseHeight,
      screen: { x: overhang + side, y: top, width, height },
      screenRadius: { bottom: Math.round(width * 0.004), top: Math.round(width * 0.004) },
      titleBarHeight: 0,
      width: lid.width + overhang * 2,
    };
  }

  const titleBarHeight =
    frame === "browser" ? Math.round(52 * unit) : frame === "none" ? 0 : Math.round(40 * unit);
  return {
    base: null,
    body: { x: 0, y: 0, width, height: height + titleBarHeight },
    bodyRadius: radius,
    height: height + titleBarHeight,
    screen: { x: 0, y: titleBarHeight, width, height },
    screenRadius: { bottom: radius, top: frame === "none" ? radius : 0 },
    titleBarHeight,
    width,
  };
}

function getAspectRatio(aspect: StudioAspect) {
  switch (aspect) {
    case "auto":
      return null;
    case "og":
      return 1200 / 630;
    case "16:9":
      return 16 / 9;
    case "1:1":
      return 1;
    case "4:5":
      return 4 / 5;
    default:
      throw new RangeError("Unexpected aspect");
  }
}

export function computeStudioLayout(screenshot: Size, options: StudioLayoutOptions): StudioLayout {
  const frame = getFrameGeometry(screenshot, options.frame, options.cornerRadius);
  const unit = getStudioUnit(screenshot.width);
  const padding = Math.max(0, options.padding) * unit;
  const ratio = getAspectRatio(options.aspect);
  let width = frame.width + padding * 2;
  let height = frame.height + padding * 2;
  if (ratio !== null) {
    const scale = Math.min(1, Math.max(0.3, options.scale));
    width = frame.width / scale + padding * 2;
    height = frame.height / scale + padding * 2;
    if (width / height > ratio) height = width / ratio;
    else width = height * ratio;
  }
  width = Math.round(width);
  height = Math.round(height);
  return {
    frame,
    frameX: Math.round((width - frame.width) / 2),
    frameY: Math.round((height - frame.height) / 2),
    height,
    outputScale: options.aspect === "og" ? 1200 / width : 1,
    unit,
    width,
  };
}

export function getGradientLine(width: number, height: number, angle: number) {
  const radians = (angle * Math.PI) / 180;
  const directionX = Math.sin(radians);
  const directionY = -Math.cos(radians);
  const halfLength = (Math.abs(width * directionX) + Math.abs(height * directionY)) / 2;
  const centerX = width / 2;
  const centerY = height / 2;
  return {
    endX: centerX + directionX * halfLength,
    endY: centerY + directionY * halfLength,
    startX: centerX - directionX * halfLength,
    startY: centerY - directionY * halfLength,
  };
}
