/** Font stacks built only from fonts that ship with common operating systems, so nothing downloads. */
export const fontStacks = [
  {
    id: "system",
    stack: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  },
  {
    id: "neo-grotesque",
    stack: 'Inter, Roboto, "Helvetica Neue", "Arial Nova", "Nimbus Sans", Arial, sans-serif',
  },
  {
    id: "humanist",
    stack: 'Seravek, "Gill Sans Nova", Ubuntu, Calibri, "DejaVu Sans", sans-serif',
  },
  {
    id: "geometric",
    stack: 'Avenir, "Avenir Next", Montserrat, Corbel, "URW Gothic", sans-serif',
  },
  { id: "classical-humanist", stack: 'Optima, Candara, "Noto Sans", sans-serif' },
  {
    id: "transitional",
    stack: 'Charter, "Bitstream Charter", "Sitka Text", Cambria, Georgia, serif',
  },
  {
    id: "old-style",
    stack: '"Iowan Old Style", "Palatino Linotype", Palatino, "URW Palladio L", P052, serif',
  },
  {
    id: "didone",
    stack: 'Didot, "Bodoni MT", "Noto Serif Display", "URW Palladio L", P052, Sylfaen, serif',
  },
  {
    id: "slab",
    stack: 'Rockwell, "Rockwell Nova", "Roboto Slab", "DejaVu Serif", "Sitka Small", serif',
  },
  {
    id: "rounded",
    stack:
      'ui-rounded, "SF Pro Rounded", "Hiragino Maru Gothic ProN", Quicksand, Comfortaa, Manjari, "Arial Rounded MT", Calibri, sans-serif',
  },
  {
    id: "industrial",
    stack:
      'Bahnschrift, "DIN Alternate", "Franklin Gothic Medium", "Nimbus Sans Narrow", sans-serif-condensed, sans-serif',
  },
  {
    id: "monospace",
    stack:
      'ui-monospace, "SF Mono", "Cascadia Code", "Source Code Pro", Menlo, Consolas, "DejaVu Sans Mono", monospace',
  },
  {
    id: "handwritten",
    stack: '"Segoe Print", "Bradley Hand", Chilanka, TSCu_Comic, casual, cursive',
  },
] as const;

export type FontStackId = (typeof fontStacks)[number]["id"];

/** The translation key of each stack's name. */
export const fontStackLabels = {
  system: "System UI",
  "neo-grotesque": "Neo-grotesque sans",
  humanist: "Humanist sans",
  geometric: "Geometric sans",
  "classical-humanist": "Classical humanist",
  transitional: "Transitional serif",
  "old-style": "Old-style serif",
  didone: "Didone serif",
  slab: "Slab serif",
  rounded: "Rounded",
  industrial: "Industrial",
  monospace: "Monospace",
  handwritten: "Handwritten",
} as const satisfies Record<FontStackId, string>;

export function getFontStack(id: FontStackId) {
  return (
    fontStacks.find(function isStack(entry) {
      return entry.id === id;
    })?.stack ?? "sans-serif"
  );
}
