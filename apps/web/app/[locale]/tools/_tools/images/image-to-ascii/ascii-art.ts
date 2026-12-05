export const asciiCharsets = ["standard", "detailed", "blocks", "braille"] as const;
export type AsciiCharset = (typeof asciiCharsets)[number];

/** Characters from empty to full ink. */
const ramps: Readonly<Record<Exclude<AsciiCharset, "braille">, string>> = {
  standard: " .:-=+*#%@",
  detailed: " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
  blocks: " ░▒▓█",
};

export interface AsciiOptions {
  /** From −100 to 100. */
  brightness: number;
  charset: AsciiCharset;
  columns: number;
  /** From −100 to 100. */
  contrast: number;
  /** For braille: spreads dots in a fixed pattern so midtones read as shades. */
  dither: boolean;
  /** Dense characters for light pixels instead of dark ones, for light text on a dark background. */
  invert: boolean;
}

interface AsciiCell {
  character: string;
  /** The cell's average color, such as `#a1b2c3`. */
  color: string;
}

export interface AsciiArt {
  lines: AsciiCell[][];
  text: string;
}

/** Monospace cells are about twice as tall as they are wide. */
const cellAspect = 0.5;

/** How many characters wide and tall the art is, and how many pixels to sample for it. */
export function getAsciiGrid(
  width: number,
  height: number,
  columns: number,
  charset: AsciiCharset,
) {
  const safeColumns = Math.max(1, Math.round(columns));
  const rows = Math.max(1, Math.round(safeColumns * (height / width) * cellAspect));
  const isBraille = charset === "braille";
  return {
    columns: safeColumns,
    rows,
    sampleHeight: isBraille ? rows * 4 : rows,
    sampleWidth: isBraille ? safeColumns * 2 : safeColumns,
  };
}

/** Applies brightness and contrast to a luminance from 0 to 255. */
export function adjustLuminance(luminance: number, brightness: number, contrast: number) {
  const contrastLevel = Math.max(-254, Math.min(254, contrast * 2.55));
  const factor = (259 * (contrastLevel + 255)) / (255 * (259 - contrastLevel));
  const adjusted = (luminance - 128) * factor + 128 + brightness * 2.55;
  return Math.min(255, Math.max(0, adjusted));
}

interface Sample {
  blue: number;
  green: number;
  /** After brightness and contrast, composited over white. */
  luminance: number;
  red: number;
}

function readSample(pixels: Uint8ClampedArray, offset: number, options: AsciiOptions): Sample {
  const alpha = (pixels[offset + 3] ?? 255) / 255;
  const red = (pixels[offset] ?? 0) * alpha + 255 * (1 - alpha);
  const green = (pixels[offset + 1] ?? 0) * alpha + 255 * (1 - alpha);
  const blue = (pixels[offset + 2] ?? 0) * alpha + 255 * (1 - alpha);
  const luminance = adjustLuminance(
    0.2126 * red + 0.7152 * green + 0.0722 * blue,
    options.brightness,
    options.contrast,
  );
  return { blue, green, luminance, red };
}

function toHex(red: number, green: number, blue: number) {
  return `#${[red, green, blue]
    .map(function toByte(channel) {
      return Math.round(channel).toString(16).padStart(2, "0");
    })
    .join("")}`;
}

function inkOf(luminance: number, invert: boolean) {
  const ink = 1 - luminance / 255;
  return invert ? 1 - ink : ink;
}

const brailleBits = [
  [0x01, 0x08],
  [0x02, 0x10],
  [0x04, 0x20],
  [0x40, 0x80],
] as const;

const bayerMatrix = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
] as const;

function convertBrailleCell(
  pixels: Uint8ClampedArray,
  sampleWidth: number,
  column: number,
  row: number,
  options: AsciiOptions,
): AsciiCell {
  let bits = 0;
  let red = 0;
  let green = 0;
  let blue = 0;
  for (let dotRow = 0; dotRow < 4; dotRow += 1) {
    for (let dotColumn = 0; dotColumn < 2; dotColumn += 1) {
      const x = column * 2 + dotColumn;
      const y = row * 4 + dotRow;
      const sample = readSample(pixels, (y * sampleWidth + x) * 4, options);
      red += sample.red;
      green += sample.green;
      blue += sample.blue;
      const threshold = options.dither ? ((bayerMatrix[y % 4]?.[x % 4] ?? 0) + 0.5) / 16 : 0.5;
      if (inkOf(sample.luminance, options.invert) > threshold) {
        bits |= brailleBits[dotRow]?.[dotColumn] ?? 0;
      }
    }
  }
  return {
    character: String.fromCodePoint(0x28_00 + bits),
    color: toHex(red / 8, green / 8, blue / 8),
  };
}

/**
 * Turns sampled RGBA pixels into rows of characters. Ramps pick one character per pixel by how
 * much ink it needs; braille packs 2 × 4 pixels into each character's dots.
 */
export function convertToAscii(
  pixels: Uint8ClampedArray,
  sampleWidth: number,
  sampleHeight: number,
  options: AsciiOptions,
): AsciiArt {
  const isBraille = options.charset === "braille";
  const columns = isBraille ? Math.floor(sampleWidth / 2) : sampleWidth;
  const rows = isBraille ? Math.floor(sampleHeight / 4) : sampleHeight;
  const ramp = options.charset === "braille" ? [] : ramps[options.charset].split("");
  const lines = Array.from({ length: rows }, function convertRow(_, row) {
    return Array.from({ length: columns }, function convertCell(__, column): AsciiCell {
      if (isBraille) return convertBrailleCell(pixels, sampleWidth, column, row, options);
      const sample = readSample(pixels, (row * sampleWidth + column) * 4, options);
      const index = Math.round(inkOf(sample.luminance, options.invert) * (ramp.length - 1));
      return {
        character: ramp[index] ?? " ",
        color: toHex(sample.red, sample.green, sample.blue),
      };
    });
  });
  const text = lines
    .map(function joinLine(line) {
      return line
        .map(function readCharacter(cell) {
          return cell.character;
        })
        .join("")
        .trimEnd();
    })
    .join("\n");
  return { lines, text };
}

/** Consecutive cells of one color, so colored output needs fewer elements. */
export function groupColorRuns(line: readonly AsciiCell[]) {
  const runs: { color: string; text: string }[] = [];
  for (const cell of line) {
    const last = runs.at(-1);
    if (last?.color === cell.color || (last && cell.character.trim() === ""))
      last.text += cell.character;
    else runs.push({ color: cell.color, text: cell.character });
  }
  return runs;
}

function escapeHtml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** A standalone HTML page showing the art in color, with every character escaped. */
export function createColoredHtml(art: AsciiArt, background: string, title: string) {
  const safeBackground = /^#[\da-f]{6}$/i.test(background) ? background : "#000000";
  const body = art.lines
    .map(function renderLine(line) {
      return groupColorRuns(line)
        .map(function renderRun(run) {
          return `<span style="color:${run.color}">${escapeHtml(run.text)}</span>`;
        })
        .join("");
    })
    .join("\n");
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>body{margin:0;background:${safeBackground}}pre{margin:16px;font:10px/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}</style>
</head>
<body>
<pre>${body}</pre>
</body>
</html>
`;
}
