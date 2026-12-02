export type CropAspect = "original" | "1:1" | "9:16" | "4:5" | "16:9" | "custom";
export type Rotation = 0 | 90 | 180 | 270;
export type ResizeOption = "original" | "scale" | "1080" | "720" | "480" | "360";

export const cropAspects = ["original", "1:1", "9:16", "4:5", "16:9", "custom"] as const;
export const rotations = [0, 90, 180, 270] as const;
export const resizeOptions = ["original", "scale", "1080", "720", "480", "360"] as const;

export interface CropRectangle {
  height: number;
  left: number;
  top: number;
  width: number;
}

interface Size {
  height: number;
  width: number;
}

function roundToEven(value: number) {
  return Math.max(2, Math.round(value / 2) * 2);
}

/** The width-to-height ratio of a crop aspect, or `null` to keep the whole frame. */
function getAspectRatio(aspect: CropAspect, custom: Size) {
  switch (aspect) {
    case "original": {
      return null;
    }
    case "1:1": {
      return 1;
    }
    case "9:16": {
      return 9 / 16;
    }
    case "4:5": {
      return 4 / 5;
    }
    case "16:9": {
      return 16 / 9;
    }
    case "custom": {
      return custom.width > 0 && custom.height > 0 ? custom.width / custom.height : null;
    }
    default: {
      return null;
    }
  }
}

/**
 * The largest crop of the given aspect that fits the upright frame, with even dimensions as
 * video encoders need. `positionX` and `positionY`, from 0 to 1, slide it across the spare
 * room; 0.5 centers it.
 */
export function computeCrop(
  frame: Size,
  aspect: CropAspect,
  custom: Size,
  positionX = 0.5,
  positionY = 0.5,
): CropRectangle | null {
  const ratio = getAspectRatio(aspect, custom);
  if (ratio === null) return null;
  const frameRatio = frame.width / frame.height;
  const width = Math.min(
    frame.width,
    roundToEven(ratio > frameRatio ? frame.width : frame.height * ratio),
  );
  const height = Math.min(
    frame.height,
    roundToEven(ratio > frameRatio ? frame.width / ratio : frame.height),
  );
  return {
    height,
    left: Math.round((frame.width - width) * Math.min(1, Math.max(0, positionX))),
    top: Math.round((frame.height - height) * Math.min(1, Math.max(0, positionY))),
    width,
  };
}

/** The frame's size after a clockwise rotation. */
export function rotateSize(size: Size, rotation: Rotation): Size {
  return rotation === 90 || rotation === 270
    ? { height: size.width, width: size.height }
    : { height: size.height, width: size.width };
}

/**
 * The encoded size after resizing an upright, cropped frame. Presets such as 720 set the shorter
 * side and never enlarge; `scale` multiplies both sides.
 */
export function computeOutputSize(frame: Size, resize: ResizeOption, scale = 1): Size {
  let factor = 1;
  if (resize === "scale") factor = Math.min(1, Math.max(0.05, scale));
  else if (resize !== "original") {
    factor = Math.min(1, Number(resize) / Math.min(frame.width, frame.height));
  }
  return { height: roundToEven(frame.height * factor), width: roundToEven(frame.width * factor) };
}
