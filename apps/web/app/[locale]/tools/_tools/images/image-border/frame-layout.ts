import type { Rect, Size } from "../editing-kit/geometry";

export const frameCanvasAspects = ["fit", "1:1", "4:5", "16:9", "9:16"] as const;

export type FrameCanvasAspect = (typeof frameCanvasAspects)[number];

export interface FrameSettings {
  readonly background: string;
  readonly borderColor: string;
  readonly borderWidth: number;
  readonly canvasAspect: FrameCanvasAspect;
  readonly circle: boolean;
  readonly cornerRadius: number;
  readonly padding: number;
  readonly shadow: boolean;
  readonly shadowBlur: number;
  readonly shadowColor: string;
  readonly shadowOffsetX: number;
  readonly shadowOffsetY: number;
  readonly shadowOpacity: number;
  readonly transparentBackground: boolean;
}

export const defaultFrameSettings: FrameSettings = {
  background: "#ffffff",
  borderColor: "#ffffff",
  borderWidth: 0,
  canvasAspect: "fit",
  circle: false,
  cornerRadius: 6,
  padding: 8,
  shadow: true,
  shadowBlur: 5,
  shadowColor: "#000000",
  shadowOffsetX: 0,
  shadowOffsetY: 2,
  shadowOpacity: 35,
  transparentBackground: true,
};

interface FrameLayout {
  readonly canvas: Size;
  readonly outer: Rect;
  readonly outerRadius: number;
  readonly photo: Rect;
  readonly photoRadius: number;
  readonly shadow: {
    readonly blur: number;
    readonly offsetX: number;
    readonly offsetY: number;
  } | null;
  readonly sourceCrop: Rect;
}

function getAspectRatio(aspect: FrameCanvasAspect) {
  if (aspect === "fit") return null;
  const [width = 1, height = 1] = aspect.split(":").map(Number);
  return width / height;
}

export function layoutFrame(image: Size, settings: FrameSettings): FrameLayout {
  const shortSide = Math.min(image.width, image.height);
  const unit = shortSide / 100;
  const sourceCrop = settings.circle
    ? {
        x: (image.width - shortSide) / 2,
        y: (image.height - shortSide) / 2,
        width: shortSide,
        height: shortSide,
      }
    : { x: 0, y: 0, width: image.width, height: image.height };
  const border = settings.borderWidth * unit;
  const padding = settings.padding * unit;
  const photoRadius = settings.circle
    ? shortSide / 2
    : (Math.min(50, settings.cornerRadius) / 100) * Math.min(sourceCrop.width, sourceCrop.height);
  const outerSize = {
    width: sourceCrop.width + border * 2,
    height: sourceCrop.height + border * 2,
  };
  const shadow = settings.shadow
    ? {
        blur: settings.shadowBlur * unit,
        offsetX: settings.shadowOffsetX * unit,
        offsetY: settings.shadowOffsetY * unit,
      }
    : null;
  const marginX = Math.max(padding, shadow ? shadow.blur + Math.abs(shadow.offsetX) : 0);
  const marginY = Math.max(padding, shadow ? shadow.blur + Math.abs(shadow.offsetY) : 0);
  let width = outerSize.width + marginX * 2;
  let height = outerSize.height + marginY * 2;
  const ratio = getAspectRatio(settings.canvasAspect);
  if (ratio !== null) {
    if (width / height < ratio) width = height * ratio;
    else height = width / ratio;
  }
  const canvas = { width: Math.round(width), height: Math.round(height) };
  const outer = {
    x: (canvas.width - outerSize.width) / 2,
    y: (canvas.height - outerSize.height) / 2,
    ...outerSize,
  };
  return {
    canvas,
    outer,
    outerRadius: photoRadius > 0 ? photoRadius + border : 0,
    photo: {
      x: outer.x + border,
      y: outer.y + border,
      width: sourceCrop.width,
      height: sourceCrop.height,
    },
    photoRadius,
    shadow,
    sourceCrop,
  };
}
