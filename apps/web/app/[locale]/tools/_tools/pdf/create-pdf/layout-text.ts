export type MeasureText = (text: string) => number;

function wrapLine(line: string, measure: MeasureText, maxWidth: number): string[] {
  if (line === "" || measure(line) <= maxWidth) return [line];
  const lines: string[] = [];
  let current = "";
  for (const token of line.split(/(\s+)/u).filter(Boolean)) {
    const candidate = current + token;
    if (measure(candidate) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (/^\s+$/u.test(token)) {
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

export function paginateLines(lines: readonly string[], linesPerPage: number) {
  const perPage = Math.max(1, Math.floor(linesPerPage));
  const pages: string[][] = [];
  for (let index = 0; index < lines.length; index += perPage) {
    pages.push(lines.slice(index, index + perPage));
  }
  return pages.length > 0 ? pages : [[]];
}
