type MeasureWidth = (text: string, fontSize: number) => number;

function wrapText(
  text: string,
  maxWidth: number,
  fontSize: number,
  measure: MeasureWidth,
): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = line === "" ? word : `${line} ${word}`;
      if (measure(candidate, fontSize) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line !== "") lines.push(line);
      if (measure(word, fontSize) <= maxWidth) {
        line = word;
        continue;
      }
      line = "";
      for (const character of word) {
        if (line !== "" && measure(line + character, fontSize) > maxWidth) {
          lines.push(line);
          line = "";
        }
        line += character;
      }
    }
    lines.push(line);
  }
  return lines;
}

interface TextBlockOptions {
  autoFit: boolean;
  headline: string;
  lineHeight: number;
  maxHeight: number;
  maxSize: number;
  maxWidth: number;
  measureHeadline: MeasureWidth;
  measureSubtitle: MeasureWidth;
  minSize: number;
  subtitle: string;
  subtitleLineHeight: number;
  subtitleRatio: number;
}

export interface TextBlock {
  gap: number;
  headlineLines: string[];
  headlineSize: number;
  height: number;
  subtitleLines: string[];
  subtitleSize: number;
}

function layoutBlock(size: number, options: TextBlockOptions): TextBlock {
  const subtitleSize = Math.max(options.minSize * 0.6, size * options.subtitleRatio);
  const headlineLines =
    options.headline.trim() === ""
      ? []
      : wrapText(options.headline.trim(), options.maxWidth, size, options.measureHeadline);
  const subtitleLines =
    options.subtitle.trim() === ""
      ? []
      : wrapText(options.subtitle.trim(), options.maxWidth, subtitleSize, options.measureSubtitle);
  const gap = headlineLines.length > 0 && subtitleLines.length > 0 ? subtitleSize * 0.9 : 0;
  const height =
    headlineLines.length * size * options.lineHeight +
    gap +
    subtitleLines.length * subtitleSize * options.subtitleLineHeight;
  return { gap, headlineLines, headlineSize: size, height, subtitleLines, subtitleSize };
}

export function fitTextBlock(options: TextBlockOptions): TextBlock {
  if (!options.autoFit) return layoutBlock(options.maxSize, options);
  const largest = layoutBlock(options.maxSize, options);
  if (largest.height <= options.maxHeight) return largest;
  let low = options.minSize;
  let high = options.maxSize;
  for (let step = 0; step < 18; step += 1) {
    const middle = (low + high) / 2;
    if (layoutBlock(middle, options).height <= options.maxHeight) low = middle;
    else high = middle;
  }
  return layoutBlock(low, options);
}
