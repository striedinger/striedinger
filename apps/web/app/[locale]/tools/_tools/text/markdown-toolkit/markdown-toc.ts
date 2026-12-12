import {
  atxHeadingPattern,
  getSetextLevel,
  markLiteralLines,
  splitMarkdownLines,
  trimClosingHashes,
} from "./markdown-lines";

interface MarkdownHeading {
  readonly anchor: string;
  readonly level: number;
  readonly line: number;
  readonly text: string;
}

export type TocStyle = "bullet" | "numbered";

export interface TocOptions {
  readonly includeTitle: boolean;
  readonly maxDepth: number;
  readonly style: TocStyle;
}

function unwrapLinks(text: string) {
  return text
    .replaceAll(/!?\[([^\]]*)\]\([^)]*\)/gu, "$1")
    .replaceAll(/!?\[([^\]]*)\]\[[^\]]*\]/gu, "$1");
}

function toPlainHeadingText(text: string) {
  return unwrapLinks(text)
    .replaceAll(/<[^>]+>/gu, "")
    .replaceAll(/`+([^`]*)`+/gu, "$1")
    .replaceAll(/(\*{1,3}|_{1,3}|~~)(?=\S)(.*?\S)\1/gu, "$2");
}

function createGithubAnchor(text: string, occurrences: Map<string, number>) {
  const base = toPlainHeadingText(text)
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
    .replaceAll(" ", "-");
  let anchor = base;
  while (occurrences.has(anchor)) {
    const count = (occurrences.get(base) ?? 0) + 1;
    occurrences.set(base, count);
    anchor = `${base}-${count}`;
  }
  occurrences.set(anchor, 0);
  return anchor;
}

function findMarkdownHeadings(markdown: string) {
  const lines = splitMarkdownLines(markdown);
  const literal = markLiteralLines(lines);
  const occurrences = new Map<string, number>();
  const headings: MarkdownHeading[] = [];

  lines.forEach(function collectHeading(line, index) {
    if (literal[index] !== 0) return;
    const atx = atxHeadingPattern.exec(line);
    if (atx) {
      const text = trimClosingHashes(atx[2] ?? "");
      headings.push({
        anchor: createGithubAnchor(text, occurrences),
        level: atx[1]?.length ?? 1,
        line: index + 1,
        text,
      });
      return;
    }
    const previousLine = index > 0 && literal[index - 1] === 0 ? lines[index - 1] : undefined;
    const setextLevel = getSetextLevel(previousLine, line);
    if (setextLevel && previousLine !== undefined) {
      const text = previousLine.trim();
      headings.push({
        anchor: createGithubAnchor(text, occurrences),
        level: setextLevel,
        line: index,
        text,
      });
    }
  });
  return headings;
}

export function buildTableOfContents(markdown: string, options: TocOptions) {
  const headings = findMarkdownHeadings(markdown).filter(function isIncluded(heading) {
    return heading.level <= options.maxDepth && (options.includeTitle || heading.level > 1);
  });
  const topLevel = Math.min(
    ...headings.map(function getLevel(heading) {
      return heading.level;
    }),
  );
  const indentWidth = options.style === "numbered" ? 3 : 2;
  const counters: number[] = [];

  return headings
    .map(function formatEntry(heading) {
      const depth = heading.level - topLevel;
      counters.length = depth + 1;
      counters[depth] = (counters[depth] ?? 0) + 1;
      const marker = options.style === "numbered" ? `${counters[depth]}.` : "-";
      const label = unwrapLinks(heading.text).replaceAll(/([[\]])/gu, "\\$1");
      return `${" ".repeat(depth * indentWidth)}${marker} [${label}](#${heading.anchor})`;
    })
    .join("\n");
}

export function insertTableOfContents(markdown: string, tableOfContents: string) {
  if (!tableOfContents) return markdown;
  const lines = splitMarkdownLines(markdown);
  const literal = markLiteralLines(lines);
  let frontMatterEnd = 0;
  if (lines[0]?.trim() === "---") {
    while (literal[0] !== 0 && literal[frontMatterEnd] === literal[0]) frontMatterEnd += 1;
  }
  const before = lines.slice(0, frontMatterEnd);
  const after = lines.slice(frontMatterEnd).join("\n").replace(/^\n+/u, "");
  return [...before, ...(before.length > 0 ? [""] : []), tableOfContents, "", after].join("\n");
}
