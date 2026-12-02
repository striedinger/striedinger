/** Measures a string's width in points. */
export type MeasureText = (text: string) => number;

/**
 * Breaks one line of text into lines no wider than `maxWidth`, at spaces where possible and
 * inside words that are too long on their own. Leading indentation is kept.
 */
export function wrapLine(line: string, measure: MeasureText, maxWidth: number): string[] {
  if (line === "" || measure(line) <= maxWidth) return [line];
  const lines: string[] = [];
  let current = "";
  for (const token of line.split(/(\s+)/).filter(Boolean)) {
    const candidate = current + token;
    if (measure(candidate) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (/^\s+$/.test(token)) {
      lines.push(current);
      current = "";
      continue;
    }
    if (current.trim()) lines.push(current.trimEnd());
    current = "";
    if (measure(token) <= maxWidth) {
      current = token;
      continue;
    }
    for (const character of token) {
      if (current && measure(current + character) > maxWidth) {
        lines.push(current);
        current = "";
      }
      current += character;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/** Wraps every line of a text, expanding tabs to four spaces. */
export function wrapText(text: string, measure: MeasureText, maxWidth: number) {
  return text
    .replaceAll("\r\n", "\n")
    .replaceAll("\r", "\n")
    .replaceAll("\t", "    ")
    .split("\n")
    .flatMap(function wrapEachLine(line) {
      return wrapLine(line, measure, maxWidth);
    });
}

/** Splits lines into pages of at most `linesPerPage`; empty text still makes one page. */
export function paginateLines(lines: readonly string[], linesPerPage: number) {
  const perPage = Math.max(1, Math.floor(linesPerPage));
  const pages: string[][] = [];
  for (let index = 0; index < lines.length; index += perPage) {
    pages.push(lines.slice(index, index + perPage));
  }
  return pages.length > 0 ? pages : [[]];
}
