import { formatHex, formatOklch, oklchToRgbInGamut, rgbToOklch, type Rgba } from "../shared/color";

export const harmonyTypes = [
  "complementary",
  "analogous",
  "triadic",
  "tetradic",
  "split-complementary",
  "monochromatic",
] as const;

export type HarmonyType = (typeof harmonyTypes)[number];

const harmonyHueOffsets = {
  complementary: [0, 180],
  analogous: [-30, 0, 30],
  triadic: [0, 120, 240],
  tetradic: [0, 90, 180, 270],
  "split-complementary": [0, 150, 210],
} as const satisfies Record<Exclude<HarmonyType, "monochromatic">, readonly number[]>;

/** Colors in harmony with a base color, rotating its OKLCH hue at constant lightness and chroma. */
export function createHarmony(color: Rgba, type: HarmonyType): Rgba[] {
  const base = rgbToOklch({ ...color, alpha: 1 });
  if (type === "monochromatic") {
    return [0.3, 0.45, 0.6, 0.75, 0.9].map(function createTone(lightness) {
      return oklchToRgbInGamut({ l: lightness, c: base.c, h: base.h, alpha: 1 });
    });
  }
  const opaque = { r: color.r, g: color.g, b: color.b, alpha: 1 };
  return harmonyHueOffsets[type].map(function rotateHue(offset) {
    return offset === 0
      ? opaque
      : oklchToRgbInGamut({ l: base.l, c: base.c, h: (base.h + offset + 360) % 360, alpha: 1 });
  });
}

const scaleSteps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;

const scaleLightness = [
  0.971, 0.936, 0.885, 0.808, 0.704, 0.637, 0.577, 0.505, 0.444, 0.396, 0.258,
];
const scaleChroma = [0.055, 0.135, 0.26, 0.48, 0.81, 1, 1.03, 0.9, 0.75, 0.6, 0.39];

export interface ScaleColor {
  color: Rgba;
  step: (typeof scaleSteps)[number];
}

/**
 * A Tailwind-like 50–950 scale in OKLCH: a fixed lightness curve, with the base color's hue and
 * chroma peaking around 500–600. With `anchor`, the step nearest the base color's lightness
 * becomes the base color itself.
 */
export function createColorScale(color: Rgba, anchor: boolean): ScaleColor[] {
  const base = rgbToOklch({ ...color, alpha: 1 });
  let anchorIndex = -1;
  if (anchor) {
    let closest = Number.POSITIVE_INFINITY;
    for (const [index, lightness] of scaleLightness.entries()) {
      const distance = Math.abs(lightness - base.l);
      if (distance < closest) {
        closest = distance;
        anchorIndex = index;
      }
    }
  }
  return scaleSteps.map(function createStep(step, index) {
    if (index === anchorIndex) return { step, color: { ...color, alpha: 1 } };
    return {
      step,
      color: oklchToRgbInGamut({
        l: scaleLightness[index] ?? 0.5,
        c: base.c * (scaleChroma[index] ?? 1),
        h: base.h,
        alpha: 1,
      }),
    };
  });
}

/**
 * Fills the unlocked slots of a palette with random colors that share a family of hues, so a
 * regenerated palette stays cohesive.
 */
export function createRandomPalette(
  current: readonly Rgba[],
  locked: readonly boolean[],
  random: () => number,
) {
  const baseHue = random() * 360;
  const hueStep = 20 + random() * 50;
  return current.map(function fillSlot(color, index) {
    if (locked[index] === true) return color;
    return oklchToRgbInGamut({
      l: 0.32 + random() * 0.6,
      c: 0.04 + random() * 0.14,
      h: (baseHue + index * hueStep) % 360,
      alpha: 1,
    });
  });
}

export interface PaletteEntry {
  color: Rgba;
  name: string;
}

/** Lowercase letters, digits, and hyphens, for CSS variable and Tailwind names. */
export function toTokenName(name: string) {
  return (
    name
      .trim()
      .toLowerCase()
      .replaceAll(/[^a-z\d]+/g, "-")
      .replaceAll(/^-+|-+$/g, "") || "color"
  );
}

export function formatCssVariables(entries: readonly PaletteEntry[], prefix: string) {
  const token = toTokenName(prefix);
  const lines = entries.map(function formatEntry(entry) {
    return `  --${token}-${entry.name}: ${formatHex(entry.color)};`;
  });
  return `:root {\n${lines.join("\n")}\n}`;
}

export function formatTailwindTheme(entries: readonly PaletteEntry[], prefix: string) {
  const token = toTokenName(prefix);
  const lines = entries.map(function formatEntry(entry) {
    return `  --color-${token}-${entry.name}: ${formatOklch(entry.color)};`;
  });
  return `@theme {\n${lines.join("\n")}\n}`;
}

export function formatTailwindConfig(entries: readonly PaletteEntry[], prefix: string) {
  const token = toTokenName(prefix);
  const lines = entries.map(function formatEntry(entry) {
    const key = /^\d+$/.test(entry.name) ? entry.name : JSON.stringify(entry.name);
    return `        ${key}: "${formatHex(entry.color)}",`;
  });
  return `export default {\n  theme: {\n    extend: {\n      colors: {\n        ${JSON.stringify(token)}: {\n${lines
    .map(function indent(line) {
      return `  ${line}`;
    })
    .join("\n")}\n        },\n      },\n    },\n  },\n};`;
}

export function formatPaletteJson(entries: readonly PaletteEntry[], prefix: string) {
  return JSON.stringify(
    {
      [toTokenName(prefix)]: Object.fromEntries(
        entries.map(function toPair(entry) {
          return [entry.name, formatHex(entry.color)];
        }),
      ),
    },
    null,
    2,
  );
}

const swatchWidth = 120;
const swatchHeight = 160;

/** The palette as an SVG of labelled swatches. */
export function formatPaletteSvg(entries: readonly PaletteEntry[]) {
  const width = entries.length * swatchWidth;
  const swatches = entries.map(function formatSwatch(entry, index) {
    const hex = formatHex(entry.color);
    const x = index * swatchWidth;
    const textColor = rgbToOklch(entry.color).l > 0.65 ? "#000000" : "#ffffff";
    return [
      `  <rect x="${String(x)}" y="0" width="${String(swatchWidth)}" height="${String(swatchHeight)}" fill="${hex}"/>`,
      `  <text x="${String(x + 12)}" y="${String(swatchHeight - 34)}" fill="${textColor}" font-family="system-ui, sans-serif" font-size="14" font-weight="600">${entry.name}</text>`,
      `  <text x="${String(x + 12)}" y="${String(swatchHeight - 14)}" fill="${textColor}" font-family="ui-monospace, monospace" font-size="12">${hex}</text>`,
    ].join("\n");
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(swatchHeight)}" viewBox="0 0 ${String(width)} ${String(swatchHeight)}">\n${swatches.join("\n")}\n</svg>`;
}
