export interface PositionedText {
  readonly fontSize: number;
  readonly text: string;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

export interface TextLine {
  fontSize: number;
  text: string;
  readonly y: number;
}

export interface TextBlock {
  readonly fontSize: number;
  readonly lines: readonly string[];
}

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
    const needsSpace = gap > fontSize * 0.15 && !/\s$/u.test(line.text) && !/^\s/u.test(item.text);
    line.text += (needsSpace ? " " : "") + item.text;
    line.fontSize =
      (line.fontSize * line.characters + fontSize * item.text.length) /
      (line.characters + item.text.length);
    line.characters += item.text.length;
    line.end = Math.max(line.end, item.x + item.width);
  }
  return lines.flatMap(function cleanLine({ fontSize, text, y }: Readonly<TextLine>) {
    const cleaned = text.replaceAll(/\s+/gu, " ").trim();
    return cleaned === "" ? [] : [{ fontSize, text: cleaned, y }];
  });
}

export function groupParagraphs(lines: readonly Readonly<TextLine>[]): TextBlock[] {
  const gaps = lines.slice(1).flatMap(function measureGap(line, index) {
    const previous = lines[index];
    const gap = previous ? previous.y - line.y : 0;
    return gap > 0 ? [gap] : [];
  });
  const usualGap = lowerQuartile(gaps);
  const blocks: { readonly fontSize: number; readonly lines: string[] }[] = [];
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

function lowerQuartile(values: readonly number[]) {
  if (values.length === 0) return 0;
  const sorted = values.toSorted(function ascending(first, second) {
    return first - second;
  });
  return sorted[Math.floor(sorted.length / 4)] ?? 0;
}

function reflowLines(lines: readonly string[]) {
  return lines.reduce(function joinLine(text, line) {
    if (text === "") return line;
    if (/\p{L}-$/u.test(text) && /^\p{Ll}/u.test(line)) return text.slice(0, -1) + line;
    return `${text} ${line}`;
  }, "");
}

export interface PlainTextOptions {
  readonly pageSeparator: string | undefined;
  readonly reflow: boolean;
}

export function toPlainText(pages: readonly (readonly TextBlock[])[], options: PlainTextOptions) {
  return pages
    .map(function writePage<Item extends TextBlock>(
      blocks: readonly Readonly<Item>[],
      index: number,
    ) {
      const body = blocks
        .map(function writeBlock<BlockType extends TextBlock>(block: Readonly<BlockType>) {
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

function guessHeadingLevel<BlockType extends TextBlock>(
  block: Readonly<BlockType>,
  bodyFontSize: number,
): 2 | 1 | 3 | undefined {
  const text = block.lines.join(" ");
  if (bodyFontSize <= 0 || text.length > 160 || block.lines.length > 3) return undefined;
  const ratio = block.fontSize / bodyFontSize;
  if (ratio >= 1.6) return 1;
  if (ratio >= 1.3) return 2;
  if (ratio >= 1.12) return 3;
  return undefined;
}

export interface HtmlOptions {
  readonly pageLabel: string | undefined;
  readonly title: string;
}

export function toHtml(pages: readonly (readonly TextBlock[])[], options: HtmlOptions) {
  const bodyFontSize = findBodyFontSize(pages);
  const sections = pages.map(function writePage<Item extends TextBlock>(
    blocks: readonly Readonly<Item>[],
    index: number,
  ) {
    const content = blocks
      .map(function writeBlock<BlockType extends TextBlock>(block: Readonly<BlockType>) {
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

export function countWords(text: string) {
  let count = 0;
  for (const segment of wordSegmenter.segment(text)) if (segment.isWordLike ?? false) count += 1;
  return count;
}

export function estimateReadingMinutes(words: number) {
  return words === 0 ? 0 : Math.max(1, Math.round(words / 230));
}
