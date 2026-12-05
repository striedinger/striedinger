export const lengthUnits = ["in", "cm", "mm"] as const;

export type LengthUnit = (typeof lengthUnits)[number];

export type PrintQuality = "excellent" | "good" | "fair" | "poor";

export interface PaperSize {
  height: number;
  id: string;
  name: string;
  unit: LengthUnit;
  width: number;
}

const millimetersPerUnit = {
  in: 25.4,
  cm: 10,
  mm: 1,
} as const satisfies Record<LengthUnit, number>;

/** Resolutions people pick for screens, office printing, photo printing, and line art. */
export const commonDpiValues = [72, 96, 150, 240, 300, 600] as const;

/** ISO 216 A sizes, North American paper, and photo print sizes, in portrait. */
export const paperSizes = [
  { id: "a0", name: "A0", width: 841, height: 1189, unit: "mm" },
  { id: "a1", name: "A1", width: 594, height: 841, unit: "mm" },
  { id: "a2", name: "A2", width: 420, height: 594, unit: "mm" },
  { id: "a3", name: "A3", width: 297, height: 420, unit: "mm" },
  { id: "a4", name: "A4", width: 210, height: 297, unit: "mm" },
  { id: "a5", name: "A5", width: 148, height: 210, unit: "mm" },
  { id: "a6", name: "A6", width: 105, height: 148, unit: "mm" },
  { id: "letter", name: "Letter", width: 8.5, height: 11, unit: "in" },
  { id: "legal", name: "Legal", width: 8.5, height: 14, unit: "in" },
  { id: "tabloid", name: "Tabloid", width: 11, height: 17, unit: "in" },
  { id: "photo-4x6", name: "4 × 6 in", width: 4, height: 6, unit: "in" },
  { id: "photo-5x7", name: "5 × 7 in", width: 5, height: 7, unit: "in" },
  { id: "photo-8x10", name: "8 × 10 in", width: 8, height: 10, unit: "in" },
  { id: "photo-11x14", name: "11 × 14 in", width: 11, height: 14, unit: "in" },
  { id: "poster-18x24", name: "18 × 24 in", width: 18, height: 24, unit: "in" },
  { id: "poster-24x36", name: "24 × 36 in", width: 24, height: 36, unit: "in" },
] as const satisfies readonly PaperSize[];

export type PaperSizeId = (typeof paperSizes)[number]["id"];

export function convertLength(value: number, from: LengthUnit, to: LengthUnit) {
  return (value * millimetersPerUnit[from]) / millimetersPerUnit[to];
}

/** The physical length of a run of pixels printed at a resolution. */
export function pixelsToLength(pixels: number, dpi: number, unit: LengthUnit) {
  return convertLength(pixels / dpi, "in", unit);
}

/** The whole pixels needed to print a length at a resolution, such as 2480 for A4's width at 300 DPI. */
export function lengthToPixels(length: number, unit: LengthUnit, dpi: number) {
  return Math.round(convertLength(length, unit, "in") * dpi);
}

/**
 * The resolution an image reaches when it fills a print area without cropping. The image
 * is matched to the paper's orientation, and the tighter side sets the result.
 */
export function getEffectiveDpi(
  pixelWidth: number,
  pixelHeight: number,
  printWidth: number,
  printHeight: number,
  unit: LengthUnit,
) {
  const widthInches = convertLength(printWidth, unit, "in");
  const heightInches = convertLength(printHeight, unit, "in");
  const imageIsLandscape = pixelWidth >= pixelHeight;
  const paperIsLandscape = widthInches >= heightInches;
  const [longSide, shortSide] =
    imageIsLandscape === paperIsLandscape
      ? [widthInches, heightInches]
      : [heightInches, widthInches];
  return Math.min(pixelWidth / longSide, pixelHeight / shortSide);
}

/**
 * How sharp a print looks up close: 300 DPI and above is photo quality, 200 DPI holds up in
 * hand, 150 DPI suits posters seen from a step back, and less looks soft.
 */
export function getPrintQuality(dpi: number): PrintQuality {
  if (dpi >= 300) {
    return "excellent";
  }
  if (dpi >= 200) {
    return "good";
  }
  if (dpi >= 150) {
    return "fair";
  }
  return "poor";
}

export function getPaperSize(id: PaperSizeId): PaperSize {
  return (
    paperSizes.find(function matchesId(paper) {
      return paper.id === id;
    }) ?? paperSizes[4]
  );
}
