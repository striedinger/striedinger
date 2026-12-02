/** A text item from pdf.js's text layer. */
export interface TextRun {
  hasEOL: boolean;
  str: string;
  transform: readonly number[];
  width: number;
}

/** A page's searchable text: its runs joined, with where each run starts. */
export interface PageText {
  runs: ReadonlyArray<{ run: TextRun; start: number }>;
  text: string;
}

export interface TextMatch {
  end: number;
  pageIndex: number;
  start: number;
}

/** Joins a page's runs, adding a space at line ends so phrases match across lines. */
export function buildPageText(runs: readonly TextRun[]): PageText {
  const positioned: Array<{ run: TextRun; start: number }> = [];
  let text = "";
  for (const run of runs) {
    positioned.push({ run, start: text.length });
    text += run.str;
    if (run.hasEOL && !text.endsWith(" ")) text += " ";
  }
  return { runs: positioned, text };
}

/**
 * Folds case and accents one UTF-16 unit at a time, so positions in the folded text match the
 * original. Units that fold to more than one character are only lowercased or kept as is.
 */
export function foldForSearch(text: string) {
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

/** Every non-overlapping occurrence of `query` across pages, ignoring case and accents. */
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

/**
 * The rectangles, in PDF user space as `[x1, y1, x2, y2]`, that cover a match. Character
 * positions inside a run are estimated from its width, which pdf.js reports per run.
 */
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
