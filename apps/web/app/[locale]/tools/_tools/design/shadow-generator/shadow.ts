import { mixColors, parseColor, roundTo, type Rgba } from "../shared/color";

export interface ShadowLayer {
  blur: number;
  /** A six-digit hex color; opacity is separate. */
  color: string;
  id: string;
  inset: boolean;
  opacity: number;
  spread: number;
  x: number;
  y: number;
}

function formatLength(value: number) {
  const rounded = roundTo(value, 2);
  return rounded === 0 ? "0" : `${String(rounded)}px`;
}

/** `rgba()` for a hex color at an opacity, which every browser reads. */
export function formatShadowColor(hex: string, opacity: number) {
  const color = parseColor(hex) ?? { r: 0, g: 0, b: 0, alpha: 1 };
  const channels = [color.r, color.g, color.b].map(function toByte(channel) {
    return Math.round(Math.min(1, Math.max(0, channel)) * 255);
  });
  return `rgba(${channels.join(", ")}, ${String(roundTo(opacity, 2))})`;
}

/** The `box-shadow` value for the layers, the first painted on top, or `none`. */
export function formatBoxShadow(layers: readonly ShadowLayer[]) {
  if (layers.length === 0) return "none";
  return layers
    .map(function formatLayer(layer) {
      return [
        layer.inset ? "inset" : "",
        formatLength(layer.x),
        formatLength(layer.y),
        formatLength(layer.blur),
        formatLength(layer.spread),
        formatShadowColor(layer.color, layer.opacity),
      ]
        .filter(Boolean)
        .join(" ");
    })
    .join(", ");
}

/** The `text-shadow` value for the layers, ignoring spread and inset, or `none`. */
export function formatTextShadow(layers: readonly ShadowLayer[]) {
  if (layers.length === 0) return "none";
  return layers
    .map(function formatLayer(layer) {
      return `${formatLength(layer.x)} ${formatLength(layer.y)} ${formatLength(layer.blur)} ${formatShadowColor(layer.color, layer.opacity)}`;
    })
    .join(", ");
}

/** A Tailwind arbitrary value class, such as `shadow-[0_4px_12px_0_rgba(0,0,0,0.2)]`. */
export function formatTailwindArbitrary(prefix: string, value: string) {
  return `${prefix}-[${value.replaceAll(", ", ",").replaceAll(" ", "_")}]`;
}

function presetLayer(
  id: string,
  values: Partial<Omit<ShadowLayer, "id">> & Pick<ShadowLayer, "x" | "y" | "blur">,
): ShadowLayer {
  return { id, spread: 0, color: "#000000", opacity: 0.2, inset: false, ...values };
}

export const boxShadowPresets = ["soft", "elevation", "neumorphic", "sharp"] as const;
export type BoxShadowPreset = (typeof boxShadowPresets)[number];

function shiftLightness(color: Rgba, toward: Rgba, amount: number) {
  return mixColors(color, toward, amount, "oklab");
}

function toHex6(color: Rgba) {
  const bytes = [color.r, color.g, color.b].map(function toHexByte(channel) {
    return Math.round(Math.min(1, Math.max(0, channel)) * 255)
      .toString(16)
      .padStart(2, "0");
  });
  return `#${bytes.join("")}`;
}

/** Layers for a box shadow preset; neumorphic shadows derive from the background color. */
export function createBoxShadowPreset(preset: BoxShadowPreset, background: string): ShadowLayer[] {
  switch (preset) {
    case "soft":
      return [
        presetLayer("soft-1", { x: 0, y: 1, blur: 2, opacity: 0.06 }),
        presetLayer("soft-2", { x: 0, y: 8, blur: 24, spread: -4, opacity: 0.12 }),
      ];
    case "elevation":
      return [
        presetLayer("elevation-1", { x: 0, y: 1, blur: 1, opacity: 0.08 }),
        presetLayer("elevation-2", { x: 0, y: 2, blur: 2, opacity: 0.08 }),
        presetLayer("elevation-3", { x: 0, y: 4, blur: 4, opacity: 0.08 }),
        presetLayer("elevation-4", { x: 0, y: 8, blur: 8, opacity: 0.08 }),
        presetLayer("elevation-5", { x: 0, y: 16, blur: 16, opacity: 0.08 }),
      ];
    case "neumorphic": {
      const base = parseColor(background) ?? { r: 0.9, g: 0.9, b: 0.92, alpha: 1 };
      const dark = toHex6(shiftLightness(base, { r: 0, g: 0, b: 0, alpha: 1 }, 0.25));
      const light = toHex6(shiftLightness(base, { r: 1, g: 1, b: 1, alpha: 1 }, 0.6));
      return [
        presetLayer("neumorphic-1", { x: 12, y: 12, blur: 24, color: dark, opacity: 0.6 }),
        presetLayer("neumorphic-2", { x: -12, y: -12, blur: 24, color: light, opacity: 0.9 }),
      ];
    }
    case "sharp":
      return [presetLayer("sharp-1", { x: 8, y: 8, blur: 0, color: "#111111", opacity: 1 })];
  }
}

export const textShadowPresets = ["extruded", "neon", "brutal", "outline"] as const;
export type TextShadowPreset = (typeof textShadowPresets)[number];

/** Layers for a text shadow preset in the given accent color. */
export function createTextShadowPreset(preset: TextShadowPreset, accent: string): ShadowLayer[] {
  switch (preset) {
    case "extruded":
      return Array.from({ length: 6 }, function createStep(_, index) {
        return presetLayer(`extruded-${String(index)}`, {
          x: index + 1,
          y: index + 1,
          blur: 0,
          color: accent,
          opacity: 1 - index * 0.12,
        });
      });
    case "neon":
      return [4, 10, 20, 40].map(function createGlow(blur) {
        return presetLayer(`neon-${String(blur)}`, {
          x: 0,
          y: 0,
          blur,
          color: accent,
          opacity: 0.9,
        });
      });
    case "brutal":
      return [presetLayer("brutal", { x: 4, y: 4, blur: 0, color: accent, opacity: 1 })];
    case "outline":
      return [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ].map(function createEdge([x = 0, y = 0]) {
        return presetLayer(`outline-${String(x)}-${String(y)}`, {
          x,
          y,
          blur: 0,
          color: accent,
          opacity: 1,
        });
      });
  }
}
