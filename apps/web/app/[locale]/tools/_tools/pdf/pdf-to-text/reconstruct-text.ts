/** A run of text on a page, in PDF coordinates (y grows upward), as pdf.js reports it. */
export interface PositionedText {
  fontSize: number;
  text: string;
  width: number;
  x: number;
  y: number;
}

export interface TextLine {
  fontSize: number;
  text: string;
  y: number;
}

/** A paragraph or heading: consecutive lines with ordinary spacing between them. */
export interface TextBlock {
  fontSize: number;
  lines: string[];
}

/**
 * Joins text runs into lines in the order the PDF draws them, which usually follows reading
 * order even across columns. A run starts a new line when its baseline moves by more than half
 * its font size; a space is added where runs are visibly apart.
 */
export function groupLines(items: readonly PositionedText[]): TextLine[] {
  const lines: Array<TextLine & { characters: number; end: number }> = [];
  for (const item of items) {
    if (item.text === "") continue;
    const fontSize = item.fontSize > 0 ? item.fontSize : 10;
    const line = lines.at(-1);
    const sameLine = line !== undefined && Math.abs(line.y - item.y) <= fontSize * 0.5;
    if (!sameLine) {
      if (item.text.trim() === "") continue;
      lines.push({
        characters: item.text.length,
        end: item.x + item.width,
        fontSize,
        text: item.text,
        y: item.y,
      });
      continue;
    }
    const gap = item.x - line.end;
    const needsSpace = gap > fontSize * 0.15 && !/\s$/.test(line.text) && !/^\s/.test(item.text);
    line.text += (needsSpace ? " " : "") + item.text;
    line.fontSize =
      (line.fontSize * line.characters + fontSize * item.text.length) /
      (line.characters + item.text.length);
    line.characters += item.text.length;
    line.end = Math.max(line.end, item.x + item.width);
  }
  return lines.flatMap(function cleanLine({ fontSize, text, y }) {
    const cleaned = text.replaceAll(/\s+/g, " ").trim();
    return cleaned === "" ? [] : [{ fontSize, text: cleaned, y }];
  });
}

/**
 * Groups lines into paragraphs. A paragraph ends where the gap to the next line is clearly
 * wider than the usual line spacing, where the font size changes, or where the text jumps up
 * (a new column).
 */
export function groupParagraphs(lines: readonly TextLine[]): TextBlock[] {
  const gaps = lines.slice(1).flatMap(function measureGap(line, index) {
    const previous = lines[index];
    const gap = previous ? previous.y - line.y : 0;
    return gap > 0 ? [gap] : [];
  });
  const usualGap = lowerQuartile(gaps);
  const blocks: TextBlock[] = [];
  let previous: TextLine | undefined;
  for (const line of lines) {
    const block = blocks.at(-1);
    const gap = previous ? previous.y - line.y : 0;
    const continuesBlock =
      block !== undefined &&
      previous !== undefined &&
      gap > 0 &&
      gap <= Math.max(usualGap * 1.4, line.fontSize * 1.9) &&
      Math.abs(line.fontSize - previous.fontSize) <= Math.max(1, previous.fontSize * 0.15);
    if (continuesBlock) {
      block.lines.push(line.text);
    } else {
      blocks.push({ fontSize: line.fontSize, lines: [line.text] });
    }
    previous = line;
  }
  return blocks;
}

/** The usual line spacing: low enough that paragraph gaps do not count. */
function lowerQuartile(values: readonly number[]) {
  if (values.length === 0) return 0;
  const sorted = values.toSorted(function ascending(first, second) {
    return first - second;
  });
  return sorted[Math.floor(sorted.length / 4)] ?? 0;
}

/** Joins a paragraph's lines into flowing text, mending words hyphenated at line ends. */
function reflowLines(lines: readonly string[]) {
  return lines.reduce(function joinLine(text, line) {
    if (text === "") return line;
    if (/\p{L}-$/u.test(text) && /^\p{Ll}/u.test(line)) return text.slice(0, -1) + line;
    return `${text} ${line}`;
  }, "");
}

export interface PlainTextOptions {
  /** Labels each page, such as `--- Page 2 ---`, from a template with `{number}`. */
  pageSeparator: string | undefined;
  reflow: boolean;
}

/** Writes pages of paragraphs as plain text, with a blank line between paragraphs. */
export function toPlainText(pages: readonly (readonly TextBlock[])[], options: PlainTextOptions) {
  return pages
    .map(function writePage(blocks, index) {
      const body = blocks
        .map(function writeBlock(block) {
          return options.reflow ? reflowLines(block.lines) : block.lines.join("\n");
        })
        .join("\n\n");
      return options.pageSeparator === undefined
        ? body
        : `${options.pageSeparator.replace("{number}", String(index + 1))}\n\n${body}`;
    })
    .filter(function hasText(page) {
      return page.trim() !== "";
    })
    .join("\n\n")
    .trim();
}

function escapeHtml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** The font size most of the text uses, which counts as body text. */
function findBodyFontSize(pages: readonly (readonly TextBlock[])[]) {
  const weights = new Map<number, number>();
  for (const block of pages.flat()) {
    const size = Math.round(block.fontSize * 2) / 2;
    const characters = block.lines.join("").length;
    weights.set(size, (weights.get(size) ?? 0) + characters);
  }
  let bodySize = 0;
  let heaviest = -1;
  for (const [size, weight] of weights) {
    if (weight > heaviest) {
      heaviest = weight;
      bodySize = size;
    }
  }
  return bodySize;
}

/** Guesses a heading level from how much larger a short block is than body text. */
function guessHeadingLevel(block: TextBlock, bodyFontSize: number) {
  const text = block.lines.join(" ");
  if (bodyFontSize <= 0 || text.length > 160 || block.lines.length > 3) return undefined;
  const ratio = block.fontSize / bodyFontSize;
  if (ratio >= 1.6) return 1;
  if (ratio >= 1.3) return 2;
  if (ratio >= 1.12) return 3;
  return undefined;
}

export interface HtmlOptions {
  /** Labels each page section, from a template with `{number}`. */
  pageLabel: string | undefined;
  title: string;
}

/** Writes pages as a simple semantic HTML document: headings, paragraphs, and page sections. */
export function toHtml(pages: readonly (readonly TextBlock[])[], options: HtmlOptions) {
  const bodyFontSize = findBodyFontSize(pages);
  const sections = pages.map(function writePage(blocks, index) {
    const content = blocks
      .map(function writeBlock(block) {
        const level = guessHeadingLevel(block, bodyFontSize);
        const text = escapeHtml(reflowLines(block.lines));
        return level ? `<h${level}>${text}</h${level}>` : `<p>${text}</p>`;
      })
      .join("\n");
    if (options.pageLabel === undefined) return content;
    const label = escapeHtml(options.pageLabel.replace("{number}", String(index + 1)));
    return `<section aria-label="${label}">\n${content}\n</section>`;
  });
  const separator = options.pageLabel === undefined ? "\n" : "\n<hr>\n";
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>${escapeHtml(options.title)}</title>
</head>
<body>
${sections.filter(Boolean).join(separator)}
</body>
</html>
`;
}

const wordSegmenter = new Intl.Segmenter(undefined, { granularity: "word" });

/** Counts words with the Unicode word rules, which also count Chinese and Japanese words. */
export function countWords(text: string) {
  let count = 0;
  for (const segment of wordSegmenter.segment(text)) if (segment.isWordLike) count += 1;
  return count;
}

/** Minutes to read at an average 230 words a minute, at least one for any text. */
export function estimateReadingMinutes(words: number) {
  return words === 0 ? 0 : Math.max(1, Math.round(words / 230));
}
