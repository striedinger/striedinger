import { mixColors, type Rgba } from "./color";

const white: Rgba = { r: 1, g: 1, b: 1, alpha: 1 };
const black: Rgba = { r: 0, g: 0, b: 0, alpha: 1 };

/**
 * Tints (mixed toward white) from lightest to the color, then shades (mixed toward black) from
 * the color to darkest, each in `steps` even sRGB mixes.
 */
export function createTintsAndShades(color: Rgba, steps: number) {
  const opaque = { ...color, alpha: 1 };
  const count = Math.max(1, Math.round(steps));
  const tints = Array.from({ length: count }, function createTint(_, index) {
    return mixColors(opaque, white, (count - index) / (count + 1), "srgb");
  });
  const shades = Array.from({ length: count }, function createShade(_, index) {
    return mixColors(opaque, black, (index + 1) / (count + 1), "srgb");
  });
  return { tints, shades };
}
