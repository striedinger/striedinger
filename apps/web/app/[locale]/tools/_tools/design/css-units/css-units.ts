import { roundTo } from "../shared/color";

export const fontRelativeUnits = ["px", "rem", "em", "%", "pt"] as const;
export type FontRelativeUnit = (typeof fontRelativeUnits)[number];

export interface FontContext {
  readonly parentSize: number;
  readonly rootSize: number;
}

export function fontUnitToPixels(value: number, unit: FontRelativeUnit, context: FontContext) {
  switch (unit) {
    case "px":
      return value;
    case "rem":
      return value * context.rootSize;
    case "em":
      return value * context.parentSize;
    case "%":
      return (value / 100) * context.parentSize;
    case "pt":
      return (value * 4) / 3;
    default:
      throw new RangeError("Unexpected unit");
  }
}

export function pixelsToFontUnit(pixels: number, unit: FontRelativeUnit, context: FontContext) {
  return pixels / fontUnitToPixels(1, unit, context);
}

export const viewportUnits = [
  "px",
  "vw",
  "vh",
  "vmin",
  "vmax",
  "svh",
  "lvh",
  "dvh",
  "svw",
  "lvw",
  "dvw",
] as const;
export type ViewportUnit = (typeof viewportUnits)[number];

export interface ViewportContext {
  readonly dynamicToolbarHeight: number;
  readonly height: number;
  readonly toolbarsVisible: boolean;
  readonly width: number;
}

function viewportUnitSize(unit: ViewportUnit, context: ViewportContext) {
  const largeHeight = context.height;
  const smallHeight = Math.max(0, context.height - context.dynamicToolbarHeight);
  const dynamicHeight = context.toolbarsVisible ? smallHeight : largeHeight;
  switch (unit) {
    case "px":
      return 1;
    case "vw":
    case "svw":
    case "lvw":
    case "dvw":
      return context.width / 100;
    case "vh":
    case "lvh":
      return largeHeight / 100;
    case "svh":
      return smallHeight / 100;
    case "dvh":
      return dynamicHeight / 100;
    case "vmin":
      return Math.min(context.width, largeHeight) / 100;
    case "vmax":
      return Math.max(context.width, largeHeight) / 100;
    default:
      throw new RangeError("Unexpected unit");
  }
}

export function convertViewportUnit(
  value: number,
  from: ViewportUnit,
  to: ViewportUnit,
  context: ViewportContext,
) {
  const size = viewportUnitSize(to, context);
  return size === 0 ? 0 : (value * viewportUnitSize(from, context)) / size;
}

export const devicePresets = [
  { id: "iphone-se", name: "iPhone SE", width: 375, height: 667, toolbar: 64 },
  { id: "iphone-16", name: "iPhone 16", width: 393, height: 852, toolbar: 84 },
  { id: "iphone-16-pro-max", name: "iPhone 16 Pro Max", width: 440, height: 956, toolbar: 84 },
  { id: "pixel-9", name: "Pixel 9", width: 412, height: 923, toolbar: 56 },
  { id: "galaxy-s24", name: "Galaxy S24", width: 360, height: 780, toolbar: 56 },
  { id: "ipad-mini", name: "iPad mini", width: 744, height: 1133, toolbar: 0 },
  { id: "ipad-air", name: "iPad Air", width: 820, height: 1180, toolbar: 0 },
  { id: "ipad-pro", name: "iPad Pro 13", width: 1032, height: 1376, toolbar: 0 },
  { id: "laptop", name: "", width: 1366, height: 768, toolbar: 0 },
  { id: "macbook-air", name: "MacBook Air 13", width: 1470, height: 956, toolbar: 0 },
  { id: "desktop-hd", name: "", width: 1920, height: 1080, toolbar: 0 },
  { id: "desktop-qhd", name: "", width: 2560, height: 1440, toolbar: 0 },
] as const;

export type DevicePresetId = (typeof devicePresets)[number]["id"];

export type SnapMode = "round" | "floor" | "ceil";

export function snapToGrid(value: number, grid: number, mode: SnapMode) {
  if (!(grid > 0)) return value;
  const multiple = value / grid;
  const snapped =
    mode === "floor"
      ? Math.floor(multiple)
      : mode === "ceil"
        ? Math.ceil(multiple)
        : Math.round(multiple);
  return roundTo(snapped * grid, 4);
}

export function parseNumberList(text: string) {
  return text
    .split(/[\s,;]+/u)
    .map(function toNumber(part) {
      return part ? Number(part.replace(/px$/iu, "")) : Number.NaN;
    })
    .filter(function filterIsFinite(entryValue) {
      return Number.isFinite(entryValue);
    });
}

export type SpacingNaming = "numeric" | "t-shirt";

const tShirtNames = [
  "3xs",
  "2xs",
  "xs",
  "sm",
  "md",
  "lg",
  "xl",
  "2xl",
  "3xl",
  "4xl",
  "5xl",
  "6xl",
  "7xl",
  "8xl",
  "9xl",
];

export interface SpacingToken {
  readonly name: string;
  readonly pixels: number;
}

export function createSpacingScale(
  base: number,
  multipliers: readonly number[],
  naming: SpacingNaming,
) {
  const sorted = [...new Set(multipliers)].toSorted(function ascending(first, second) {
    return first - second;
  });
  const zeroIndex = sorted.indexOf(0);
  const offset = Math.max(0, 4 - (sorted.length - (zeroIndex === -1 ? 0 : 1)) / 2);
  let position = 0;
  return sorted.map(function createToken(multiplier): SpacingToken {
    if (naming === "numeric" || multiplier === 0) {
      return { name: String(multiplier), pixels: roundTo(base * multiplier, 4) };
    }
    const name = tShirtNames[Math.round(offset) + position] ?? `${String(position)}x`;
    position += 1;
    return { name, pixels: roundTo(base * multiplier, 4) };
  });
}

export function formatLength(pixels: number, unit: "px" | "rem", rootSize: number) {
  const value = unit === "rem" ? pixels / rootSize : pixels;
  return value === 0 ? "0" : `${String(roundTo(value, 4))}${unit}`;
}

function cssName(name: string) {
  return name.replaceAll(".", "_");
}

export function formatSpacingCss(
  tokens: readonly SpacingToken[],
  unit: "px" | "rem",
  rootSize: number,
) {
  const lines = tokens.map(function formatToken(token) {
    return `  --space-${cssName(token.name)}: ${formatLength(token.pixels, unit, rootSize)};`;
  });
  return `:root {\n${lines.join("\n")}\n}`;
}

export function formatSpacingTailwindTheme(
  tokens: readonly SpacingToken[],
  unit: "px" | "rem",
  rootSize: number,
) {
  const lines = tokens.map(function formatToken(token) {
    return `  --spacing-${cssName(token.name)}: ${formatLength(token.pixels, unit, rootSize)};`;
  });
  return `@theme {\n${lines.join("\n")}\n}`;
}

export function formatSpacingTailwindConfig(
  tokens: readonly SpacingToken[],
  unit: "px" | "rem",
  rootSize: number,
) {
  const lines = tokens.map(function formatToken(token) {
    return `        ${JSON.stringify(token.name)}: "${formatLength(token.pixels, unit, rootSize)}",`;
  });
  return `export default {\n  theme: {\n    extend: {\n      spacing: {\n${lines.join("\n")}\n      },\n    },\n  },\n};`;
}

export type TableFormat = "csv" | "markdown";

function escapeCsv(cell: string) {
  return /[",\n]/u.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;
}

function formatMarkdownRow(row: readonly string[]) {
  return `| ${row
    .map(function escapePipe(cell) {
      return cell.replaceAll("|", "\\|");
    })
    .join(" | ")} |`;
}

export function formatTable(
  header: readonly string[],
  rows: readonly (readonly string[])[],
  format: TableFormat,
) {
  if (format === "csv") {
    return [header, ...rows]
      .map(function formatCsvRow(row) {
        return row
          .map(function mapEscapeCsv(entryValue) {
            return escapeCsv(entryValue);
          })
          .join(",");
      })
      .join("\n");
  }
  return [
    formatMarkdownRow(header),
    formatMarkdownRow(
      header.map(function divider() {
        return "---";
      }),
    ),
    ...rows.map(function mapFormatMarkdownRow(entryValue) {
      return formatMarkdownRow(entryValue);
    }),
  ].join("\n");
}

export const commonPixelSizes = [
  1, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 56, 64, 72, 80, 96, 128,
];

export const tailwindSpacingMultipliers = [
  0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32,
];
