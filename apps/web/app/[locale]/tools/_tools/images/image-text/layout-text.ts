/** Measures the width of text at a font size in pixels. */
export type MeasureText = (text: string, size: number) => number;

const lineHeight = 1.15;

function breakLongWord(word: string, maxWidth: number, measure: MeasureText, size: number) {
  const pieces: string[] = [];
  let piece = "";
  for (const character of word) {
    if (piece && measure(piece + character, size) > maxWidth) {
      pieces.push(piece);
      piece = character;
    } else {
      piece += character;
    }
  }
  if (piece) pieces.push(piece);
  return pieces;
}

/** Wraps text into lines no wider than `maxWidth`, keeping its own line breaks. */
export function wrapText(text: string, maxWidth: number, measure: MeasureText, size: number) {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (measure(candidate, size) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      if (measure(word, size) <= maxWidth) {
        line = word;
        continue;
      }
      const pieces = breakLongWord(word, maxWidth, measure, size);
      line = pieces.pop() ?? "";
      lines.push(...pieces);
    }
    lines.push(line);
  }
  return lines;
}

/** The height of lines of text at a font size. */
export function getTextBlockHeight(lineCount: number, size: number) {
  return lineCount * size * lineHeight;
}

/**
 * The largest font size, between a minimum and maximum, at which wrapped text fits a box,
 * found by bisection.
 */
export function fitTextToBox(
  text: string,
  box: { height: number; width: number },
  measure: MeasureText,
  limits: { max: number; min: number },
) {
  function fits(size: number) {
    const lines = wrapText(text, box.width, measure, size);
    const widest = Math.max(
      0,
      ...lines.map(function measureLine(line) {
        return measure(line, size);
      }),
    );
    return widest <= box.width && getTextBlockHeight(lines.length, size) <= box.height;
  }
  let low = limits.min;
  let high = limits.max;
  if (fits(high)) low = high;
  for (let step = 0; step < 18 && high - low > 0.5; step += 1) {
    const middle = (low + high) / 2;
    if (fits(middle)) low = middle;
    else high = middle;
  }
  return { size: low, lines: wrapText(text, box.width, measure, low) };
}
