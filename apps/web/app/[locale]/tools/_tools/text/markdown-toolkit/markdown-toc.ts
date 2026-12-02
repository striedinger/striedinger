import {
  atxHeadingPattern,
  getSetextLevel,
  markLiteralLines,
  splitMarkdownLines,
  trimClosingHashes,
} from "./markdown-lines";

interface MarkdownHeading {
  anchor: string;
  level: number;
  /** One-based line number of the heading. */
  line: number;
  text: string;
}

export type TocStyle = "bullet" | "numbered";

export interface TocOptions {
  includeTitle: boolean;
  maxDepth: number;
  style: TocStyle;
}

/** Replaces links and images with their text, so headings read as they render. */
function unwrapLinks(text: string) {
  return text
    .replaceAll(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replaceAll(/!?\[([^\]]*)\]\[[^\]]*\]/g, "$1");
}

/** The plain text GitHub renders for a heading: no links, code ticks, emphasis, or HTML. */
function toPlainHeadingText(text: string) {
  return unwrapLinks(text)
    .replaceAll(/<[^>]+>/g, "")
    .replaceAll(/`+([^`]*)`+/g, "$1")
    .replaceAll(/(\*{1,3}|_{1,3}|~~)(?=\S)(.*?\S)\1/g, "$2");
}

/**
 * Creates a GitHub heading anchor: lowercase, punctuation removed, spaces as hyphens, and a
 * `-1`, `-2`… suffix for repeats, tracked in `occurrences`.
 */
export function createGithubAnchor(text: string, occurrences: Map<string, number>) {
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

/** Lists ATX and setext headings outside code blocks, with their GitHub anchors. */
export function findMarkdownHeadings(markdown: string) {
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

/** Builds a nested Markdown list linking to every heading within the chosen depth. */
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
      const label = unwrapLinks(heading.text).replaceAll(/([[\]])/g, "\\$1");
      return `${" ".repeat(depth * indentWidth)}${marker} [${label}](#${heading.anchor})`;
    })
    .join("\n");
}

/** Puts a table of contents at the top of a document, after any front matter. */
export function insertTableOfContents(markdown: string, tableOfContents: string) {
  if (!tableOfContents) return markdown;
  const lines = splitMarkdownLines(markdown);
  const literal = markLiteralLines(lines);
  let frontMatterEnd = 0;
  if (lines[0]?.trim() === "---") {
    while (literal[0] !== 0 && literal[frontMatterEnd] === literal[0]) frontMatterEnd += 1;
  }
  const before = lines.slice(0, frontMatterEnd);
  const after = lines.slice(frontMatterEnd).join("\n").replace(/^\n+/, "");
  return [...before, ...(before.length > 0 ? [""] : []), tableOfContents, "", after].join("\n");
}
