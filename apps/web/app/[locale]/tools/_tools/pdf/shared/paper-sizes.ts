const pointsPerInch = 72;
const millimetersPerInch = 25.4;

/** A standard paper size in PDF points (1/72 inch), portrait. */
export interface PaperSize {
  /** The size's standard name, such as `A4` or `Letter`; ISO names are the same in every language. */
  name: PaperSizeName;
  width: number;
  height: number;
}

export type PaperSizeName =
  | "A0"
  | "A1"
  | "A2"
  | "A3"
  | "A4"
  | "A5"
  | "A6"
  | "B4"
  | "B5"
  | "Letter"
  | "Legal"
  | "Tabloid"
  | "Executive";

function fromMillimeters(name: PaperSizeName, width: number, height: number): PaperSize {
  return {
    name,
    width: (width / millimetersPerInch) * pointsPerInch,
    height: (height / millimetersPerInch) * pointsPerInch,
  };
}

function fromInches(name: PaperSizeName, width: number, height: number): PaperSize {
  return { name, width: width * pointsPerInch, height: height * pointsPerInch };
}

/** ISO A and B sizes and the common North American sizes, smallest tolerance first. */
export const paperSizes: readonly PaperSize[] = [
  fromMillimeters("A0", 841, 1189),
  fromMillimeters("A1", 594, 841),
  fromMillimeters("A2", 420, 594),
  fromMillimeters("A3", 297, 420),
  fromMillimeters("A4", 210, 297),
  fromMillimeters("A5", 148, 210),
  fromMillimeters("A6", 105, 148),
  fromMillimeters("B4", 250, 353),
  fromMillimeters("B5", 176, 250),
  fromInches("Letter", 8.5, 11),
  fromInches("Legal", 8.5, 14),
  fromInches("Tabloid", 11, 17),
  fromInches("Executive", 7.25, 10.5),
];

/** About a millimeter, which absorbs rounding in how PDF writers store paper sizes. */
const matchTolerance = 3;

/**
 * Names the standard paper size a page matches in either orientation, such as A4 for
 * 595 × 842 points, or `undefined` for a custom size.
 */
export function matchPaperSize(width: number, height: number): PaperSize | undefined {
  const shortSide = Math.min(width, height);
  const longSide = Math.max(width, height);
  return paperSizes.find(function matchesSize(size) {
    return (
      Math.abs(size.width - shortSide) <= matchTolerance &&
      Math.abs(size.height - longSide) <= matchTolerance
    );
  });
}

/** Converts PDF points to millimeters. */
export function pointsToMillimeters(points: number) {
  return (points / pointsPerInch) * millimetersPerInch;
}

/** Converts PDF points to inches. */
export function pointsToInches(points: number) {
  return points / pointsPerInch;
}
