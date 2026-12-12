export interface TextRun {
  readonly hasEOL: boolean;
  readonly str: string;
  readonly transform: readonly number[];
  readonly width: number;
}

export interface PageText {
  readonly runs: ReadonlyArray<{ readonly run: TextRun; readonly start: number }>;
  readonly text: string;
}

export interface TextMatch {
  readonly end: number;
  readonly pageIndex: number;
  readonly start: number;
}

export function buildPageText(runs: readonly TextRun[]): PageText {
  const positioned: Array<{ readonly run: TextRun; readonly start: number }> = [];
  let text = "";
  for (const run of runs) {
    positioned.push({ run, start: text.length });
    text += run.str;
    if (run.hasEOL && !text.endsWith(" ")) text += " ";
  }
  return { runs: positioned, text };
}

function foldForSearch(text: string) {
  let folded = "";
  for (const character of text) {
    const stripped = character.normalize("NFD").replaceAll(/\p{M}/gu, "").toLowerCase();
    const lowered = character.toLowerCase();
    if (stripped.length === character.length) folded += stripped;
    else if (lowered.length === character.length) folded += lowered;
    else folded += character;
  }
  return folded.replaceAll(/\s/gu, " ");
}

export function findTextMatches(pages: readonly PageText[], query: string): TextMatch[] {
  const needle = foldForSearch(query.trim()).replaceAll(/ +/gu, " ");
  if (needle === "") return [];
  const matches: TextMatch[] = [];
  for (const [pageIndex, page] of pages.entries()) {
    const haystack = foldForSearch(page.text);
    let start = haystack.indexOf(needle);
    while (start !== -1) {
      matches.push({ end: start + needle.length, pageIndex, start });
      start = haystack.indexOf(needle, start + needle.length);
    }
  }
  return matches;
}

export function getMatchRectangles(page: PageText, match: Pick<TextMatch, "end" | "start">) {
  const rectangles: Array<[number, number, number, number]> = [];
  for (const { run, start } of page.runs) {
    const length = run.str.length;
    const runEnd = start + length;
    if (length === 0 || runEnd <= match.start || start >= match.end) continue;
    const from = (Math.max(match.start, start) - start) / length;
    const to = (Math.min(match.end, runEnd) - start) / length;
    const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = run.transform;
    const directionLength = Math.hypot(a, b) || 1;
    const alongX = a / directionLength;
    const alongY = b / directionLength;
    const fontHeight = Math.hypot(c, d) || directionLength;
    const corners = [from * run.width, to * run.width].flatMap(function cornersAt(offset) {
      return [-0.25 * fontHeight, 0.85 * fontHeight].map(function cornerAt(rise) {
        return [e + alongX * offset - alongY * rise, f + alongY * offset + alongX * rise] as const;
      });
    });
    const xs = corners.map(function xOf(corner) {
      return corner[0];
    });
    const ys = corners.map(function yOf(corner) {
      return corner[1];
    });
    rectangles.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
  }
  return rectangles;
}
