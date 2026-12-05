import type { TextFontId } from "../editing-kit/text-layers";

import {
  getAnchoredCenter,
  getRotatedBounds,
  type GridAnchor,
  type Point,
  type Size,
} from "../editing-kit/geometry";

export type WatermarkLayout = "single" | "tiled";

/** Lengths are percentages of the image width, so a batch is marked consistently. */
export interface WatermarkSettings {
  anchor: GridAnchor;
  bold: boolean;
  color: string;
  fontId: TextFontId;
  layout: WatermarkLayout;
  margin: number;
  /** From 0 to 100. */
  opacity: number;
  /** Degrees clockwise. */
  rotation: number;
  shadow: boolean;
  size: number;
  /** The gap between tiles. */
  spacing: number;
  text: string;
}

export const defaultWatermarkSettings: WatermarkSettings = {
  anchor: "bottom-right",
  bold: true,
  color: "#ffffff",
  fontId: "system",
  layout: "single",
  margin: 3,
  opacity: 60,
  rotation: 0,
  shadow: true,
  size: 4,
  spacing: 12,
  text: "",
};

/**
 * The centers to draw the watermark at: one anchored point, or a staggered grid along the
 * rotation that covers the whole image.
 */
export function getWatermarkCenters(
  image: Size,
  textBox: Size,
  settings: Pick<WatermarkSettings, "anchor" | "layout" | "margin" | "rotation" | "spacing">,
): Point[] {
  if (settings.layout === "single") {
    const rotated = getRotatedBounds(textBox, settings.rotation);
    return [
      getAnchoredCenter(settings.anchor, image, rotated, (settings.margin / 100) * image.width),
    ];
  }
  const gap = (settings.spacing / 100) * image.width;
  const stepX = Math.max(1, textBox.width + gap);
  const stepY = Math.max(1, textBox.height + gap);
  const radians = (settings.rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const center = { x: image.width / 2, y: image.height / 2 };
  const reach =
    Math.hypot(image.width, image.height) / 2 + Math.hypot(textBox.width, textBox.height);
  const rows = Math.ceil(reach / stepY);
  const columns = Math.ceil(reach / stepX) + 1;
  const margin = Math.hypot(textBox.width, textBox.height) / 2;
  const centers: Point[] = [];
  for (let row = -rows; row <= rows; row += 1) {
    const offset = row % 2 === 0 ? 0 : stepX / 2;
    for (let column = -columns; column <= columns; column += 1) {
      const u = column * stepX + offset;
      const v = row * stepY;
      const x = center.x + u * cos - v * sin;
      const y = center.y + u * sin + v * cos;
      if (x >= -margin && x <= image.width + margin && y >= -margin && y <= image.height + margin) {
        centers.push({ x, y });
      }
    }
  }
  return centers;
}
