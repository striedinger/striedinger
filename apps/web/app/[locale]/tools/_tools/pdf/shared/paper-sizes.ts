const pointsPerInch = 72;
const millimetersPerInch = 25.4;

export interface PaperSize {
  readonly name: PaperSizeName;
  readonly width: number;
  readonly height: number;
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

const matchTolerance = 3;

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

export function pointsToMillimeters(points: number) {
  return (points / pointsPerInch) * millimetersPerInch;
}

export function pointsToInches(points: number) {
  return points / pointsPerInch;
}
