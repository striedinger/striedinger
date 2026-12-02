import type { PaletteColor } from "./extract-palette";

import { formatHexColor, rgbToHsl } from "../generators-shared/color-math";

export const paletteExportFormats = ["css", "tailwind4", "tailwind3", "json"] as const;
export type PaletteExportFormat = (typeof paletteExportFormats)[number];

/** Writes a palette as CSS custom properties, a Tailwind theme, or JSON. */
export function formatPalette(palette: readonly PaletteColor[], format: PaletteExportFormat) {
  const hexes = palette.map(function toHex(entry) {
    return formatHexColor(entry.color);
  });
  switch (format) {
    case "css":
      return `:root {\n${hexes
        .map(function declare(hex, index) {
          return `  --palette-${index + 1}: ${hex};`;
        })
        .join("\n")}\n}`;
    case "tailwind4":
      return `@theme {\n${hexes
        .map(function declare(hex, index) {
          return `  --color-palette-${index + 1}: ${hex};`;
        })
        .join("\n")}\n}`;
    case "tailwind3":
      return `module.exports = {\n  theme: {\n    extend: {\n      colors: {\n        palette: {\n${hexes
        .map(function declare(hex, index) {
          return `          ${index + 1}: "${hex}",`;
        })
        .join("\n")}\n        },\n      },\n    },\n  },\n};`;
    case "json":
      return JSON.stringify(
        palette.map(function describe(entry, index) {
          const [hue, saturation, lightness] = rgbToHsl(entry.color);
          return {
            hex: hexes[index],
            rgb: entry.color,
            hsl: [Math.round(hue), Math.round(saturation), Math.round(lightness)],
            share: Math.round(entry.share * 1000) / 1000,
          };
        }),
        null,
        2,
      );
  }
}
