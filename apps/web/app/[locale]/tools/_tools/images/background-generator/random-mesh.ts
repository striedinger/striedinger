import type { MeshDesign } from "./background-design";

import { formatHexColor, type RgbColor } from "../generators-shared/color-math";

function hslToRgb(hue: number, saturation: number, lightness: number): RgbColor {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const segment = (hue / 60) % 6;
  const second = chroma * (1 - Math.abs((segment % 2) - 1));
  const [red, green, blue] =
    segment < 1
      ? [chroma, second, 0]
      : segment < 2
        ? [second, chroma, 0]
        : segment < 3
          ? [0, chroma, second]
          : segment < 4
            ? [0, second, chroma]
            : segment < 5
              ? [second, 0, chroma]
              : [chroma, 0, second];
  const offset = lightness - chroma / 2;
  return [(red + offset) * 255, (green + offset) * 255, (blue + offset) * 255];
}

/** A fresh mesh of harmonious colors: hues spread around a random start, on a dark or light base. */
export function createRandomMesh(pointCount: number, spread: number): MeshDesign {
  const startHue = Math.random() * 360;
  const isDark = Math.random() < 0.5;
  return {
    base: formatHexColor(hslToRgb(startHue, 0.45, isDark ? 0.08 : 0.94)),
    spread,
    points: Array.from({ length: Math.max(2, pointCount) }, function createPoint() {
      return {
        id: crypto.randomUUID(),
        x: Math.round(Math.random() * 100),
        y: Math.round(Math.random() * 100),
        color: formatHexColor(
          hslToRgb(
            (startHue + Math.random() * 150) % 360,
            0.65 + Math.random() * 0.3,
            isDark ? 0.55 : 0.65,
          ),
        ),
      };
    }),
  };
}
