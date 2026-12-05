import { encode } from "uqr";

export type QrErrorCorrection = "L" | "M" | "Q" | "H";
export type QrModuleShape = "square" | "rounded" | "dots";

export interface QrMatrix {
  /** Rows of modules, `true` for dark, including the quiet zone. */
  modules: readonly (readonly boolean[])[];
  quietZone: number;
  size: number;
}

export interface QrStyle {
  background: string;
  foreground: string;
  /** An image URL drawn in the center, already sized by `logoScale`. */
  logoHref?: string | undefined;
  /** The logo's share of the code's width, capped at 24%. */
  logoScale?: number;
  shape: QrModuleShape;
}

/** The style choices of the QR generator. */
export interface QrStyleSettings {
  background: string;
  errorCorrection: QrErrorCorrection;
  foreground: string;
  logoHref: string | undefined;
  logoScale: number;
  quietZone: number;
  shape: QrModuleShape;
}

/** The largest share of the code a center logo may cover while H error correction can still recover it. */
export const maximumLogoScale = 0.24;

/**
 * Encodes text as a QR code matrix. Returns `undefined` when the content does not fit in the
 * largest QR code at the chosen error correction.
 */
export function createQrMatrix(
  text: string,
  errorCorrection: QrErrorCorrection,
  quietZone: number,
): QrMatrix | undefined {
  try {
    const result = encode(text, { ecc: errorCorrection, border: quietZone });
    return { modules: result.data, quietZone, size: result.size };
  } catch {
    return undefined;
  }
}

function escapeAttribute(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function getFinderOrigins({ quietZone, size }: QrMatrix) {
  const far = size - quietZone - 7;
  return [
    [quietZone, quietZone],
    [far, quietZone],
    [quietZone, far],
  ] as const;
}

function isInFinder(matrix: QrMatrix, column: number, row: number) {
  return getFinderOrigins(matrix).some(function containsModule([x, y]) {
    return column >= x && column < x + 7 && row >= y && row < y + 7;
  });
}

function renderFinder(x: number, y: number, style: QrStyle) {
  const radii = {
    square: [0, 0, 0],
    rounded: [1.6, 1.1, 0.8],
    dots: [3.5, 2.5, 1.5],
  }[style.shape];
  return [
    `<rect x="${x}" y="${y}" width="7" height="7" rx="${radii[0]}" fill="${style.foreground}"/>`,
    `<rect x="${x + 1}" y="${y + 1}" width="5" height="5" rx="${radii[1]}" fill="${style.background}"/>`,
    `<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="${radii[2]}" fill="${style.foreground}"/>`,
  ].join("");
}

/** Renders a QR matrix as a standalone SVG document in module units. */
export function renderQrSvg(matrix: QrMatrix, style: QrStyle) {
  const { size, quietZone } = matrix;
  const innerSize = size - quietZone * 2;
  const logoScale = Math.min(style.logoScale ?? 0, maximumLogoScale);
  const logoSize = style.logoHref ? Math.ceil(innerSize * logoScale) : 0;
  const logoStart = (size - logoSize) / 2;
  const clearStart = logoStart - 0.5;
  const clearEnd = logoStart + logoSize + 0.5;
  const squarePath: string[] = [];
  const shapes: string[] = [];

  for (const [row, cells] of matrix.modules.entries()) {
    for (const [column, isDark] of cells.entries()) {
      if (!isDark || isInFinder(matrix, column, row)) continue;
      if (
        logoSize > 0 &&
        column + 1 > clearStart &&
        column < clearEnd &&
        row + 1 > clearStart &&
        row < clearEnd
      ) {
        continue;
      }
      if (style.shape === "square") squarePath.push(`M${column} ${row}h1v1h-1z`);
      else if (style.shape === "rounded") {
        shapes.push(
          `<rect x="${column + 0.05}" y="${row + 0.05}" width="0.9" height="0.9" rx="0.3"/>`,
        );
      } else {
        shapes.push(`<circle cx="${column + 0.5}" cy="${row + 0.5}" r="0.42"/>`);
      }
    }
  }

  const finders = getFinderOrigins(matrix)
    .map(function renderOrigin([x, y]) {
      return renderFinder(x, y, style);
    })
    .join("");
  const modulesMarkup =
    style.shape === "square"
      ? `<path fill="${style.foreground}" d="${squarePath.join("")}"/>`
      : `<g fill="${style.foreground}">${shapes.join("")}</g>`;
  const logoMarkup =
    style.logoHref && logoSize > 0
      ? `<rect x="${logoStart - 0.5}" y="${logoStart - 0.5}" width="${logoSize + 1}" height="${logoSize + 1}" rx="1" fill="${style.background}"/><image href="${escapeAttribute(style.logoHref)}" x="${logoStart}" y="${logoStart}" width="${logoSize}" height="${logoSize}" preserveAspectRatio="xMidYMid meet"/>`
      : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="${style.shape === "square" ? "crispEdges" : "geometricPrecision"}"><rect width="${size}" height="${size}" fill="${style.background}"/>${modulesMarkup}${finders}${logoMarkup}</svg>`;
}
