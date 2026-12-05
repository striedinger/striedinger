import { measureText, splitGraphemes, type CountingMethod } from "../shared/text-length";

export const threadPlatforms = ["x", "threads", "bluesky", "mastodon"] as const;

export type ThreadPlatform = (typeof threadPlatforms)[number];

export const threadPlatformRules: Readonly<
  Record<ThreadPlatform, { limit: number; method: CountingMethod; name: string }>
> = {
  x: { limit: 280, method: "twitter", name: "X" },
  threads: { limit: 500, method: "code-points", name: "Threads" },
  bluesky: { limit: 300, method: "graphemes", name: "Bluesky" },
  mastodon: { limit: 500, method: "mastodon", name: "Mastodon" },
};

export const numberingStyles = ["slash", "parentheses", "brackets", "thread", "none"] as const;

export type NumberingStyle = (typeof numberingStyles)[number];

export interface SplitOptions {
  numbering: NumberingStyle;
  platform: ThreadPlatform;
  position: "start" | "end";
}

interface Atom {
  /** The whitespace that joins this atom to the previous one: a space, a line break, or a blank line. */
  before: string;
  startsParagraph: boolean;
  startsSentence: boolean;
  text: string;
}

/** The label for a post's position, such as `2/7`, `(2/7)`, or `🧵 2/7`. */
export function formatNumbering(style: NumberingStyle, index: number, total: number) {
  const fraction = `${index}/${total}`;
  switch (style) {
    case "slash":
      return fraction;
    case "parentheses":
      return `(${fraction})`;
    case "brackets":
      return `[${fraction}]`;
    case "thread":
      return `🧵 ${fraction}`;
    case "none":
      return "";
  }
}

const manualBreak = /^\s*(?:-{3,}|={3,})\s*$/m;

/**
 * Splits text into numbered posts that fit a platform's limit, counted the platform's way
 * with the numbering included. Posts break between paragraphs or sentences when that keeps
 * them reasonably full, otherwise between words, and never inside a word or link unless a
 * single word is longer than a whole post. A line of `---` forces a break.
 */
export function splitThread(text: string, options: SplitOptions): string[] {
  const { limit, method } = threadPlatformRules[options.platform];
  const sections = text
    .replaceAll(/\r\n?/g, "\n")
    .split(manualBreak)
    .map(function trimSection(section) {
      return section.trim();
    })
    .filter(Boolean);
  if (sections.length === 0) return [];

  let total = 1;
  let bodies: string[] = [];
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const reserve =
      options.numbering === "none"
        ? 0
        : measureText(`${formatNumbering(options.numbering, total, total)} `, method).length;
    const budget = Math.max(1, limit - reserve);
    bodies = sections.flatMap(function packSection(section) {
      return packAtoms(tokenize(section), budget, method);
    });
    if (bodies.length <= total || options.numbering === "none") break;
    total = bodies.length;
  }
  const count = bodies.length;
  return bodies.map(function numberPost(body, index) {
    const label = formatNumbering(options.numbering, index + 1, count);
    if (label === "") return body;
    return options.position === "start" ? `${label} ${body}` : `${body} ${label}`;
  });
}

/** Removes numbering added by `splitThread`, so edited posts can be split again. */
export function stripNumbering(post: string) {
  return post
    .replace(/^\s*(?:🧵\s*)?[([]?\d+\/\d+[)\]]?\s+/u, "")
    .replace(/\s+(?:🧵\s*)?[([]?\d+\/\d+[)\]]?\s*$/u, "")
    .trim();
}

let sentenceSegmenter: Intl.Segmenter | null | undefined;

function findSentenceStarts(paragraph: string) {
  if (sentenceSegmenter === undefined) {
    sentenceSegmenter =
      typeof Intl.Segmenter === "function"
        ? new Intl.Segmenter(undefined, { granularity: "sentence" })
        : null;
  }
  const starts = new Set<number>([0]);
  if (sentenceSegmenter) {
    for (const segment of sentenceSegmenter.segment(paragraph)) starts.add(segment.index);
  } else {
    for (const match of paragraph.matchAll(/[.!?…]+["')\]]*\s+/gu))
      starts.add(match.index + match[0].length);
  }
  return starts;
}

function tokenize(section: string): Atom[] {
  const atoms: Atom[] = [];
  const paragraphs = section.split(/\n[ \t]*\n\s*/);
  for (const [paragraphIndex, paragraph] of paragraphs.entries()) {
    const sentenceStarts = findSentenceStarts(paragraph);
    let isFirstInParagraph = true;
    for (const match of paragraph.matchAll(/(\s*)(\S+)/gu)) {
      const whitespace = match[1] ?? "";
      const word = match[2] ?? "";
      const wordStart = match.index + whitespace.length;
      atoms.push({
        before: isFirstInParagraph
          ? paragraphIndex === 0
            ? ""
            : "\n\n"
          : whitespace.includes("\n")
            ? "\n"
            : " ",
        startsParagraph: isFirstInParagraph,
        startsSentence: isFirstInParagraph || sentenceStarts.has(wordStart),
        text: word,
      });
      isFirstInParagraph = false;
    }
  }
  return atoms;
}

function joinAtoms(atoms: readonly Atom[]) {
  return atoms
    .map(function joinAtom(atom, index) {
      return index === 0 ? atom.text : atom.before + atom.text;
    })
    .join("");
}

function packAtoms(input: readonly Atom[], budget: number, method: CountingMethod): string[] {
  const atoms = input.flatMap(function splitOversized(atom) {
    return measureText(atom.text, method).length > budget
      ? splitWord(atom, budget, method)
      : [atom];
  });
  const posts: string[] = [];
  let start = 0;
  while (start < atoms.length) {
    let end = start + 1;
    while (
      end < atoms.length &&
      measureText(joinAtoms(atoms.slice(start, end + 1)), method).length <= budget
    ) {
      end += 1;
    }
    if (end < atoms.length) end = findPreferredBreak(atoms, start, end, budget, method);
    posts.push(joinAtoms(atoms.slice(start, end)));
    start = end;
  }
  return posts;
}

function findPreferredBreak(
  atoms: readonly Atom[],
  start: number,
  end: number,
  budget: number,
  method: CountingMethod,
) {
  for (const [flag, minimumFill] of [
    ["startsParagraph", 0.4],
    ["startsSentence", 0.6],
  ] as const) {
    for (let candidate = end - 1; candidate > start; candidate -= 1) {
      if (!atoms[candidate]?.[flag]) continue;
      if (
        measureText(joinAtoms(atoms.slice(start, candidate)), method).length >=
        budget * minimumFill
      )
        return candidate;
      break;
    }
  }
  return end;
}

function splitWord(atom: Atom, budget: number, method: CountingMethod): Atom[] {
  const pieces: Atom[] = [];
  let current = "";
  for (const { segment } of splitGraphemes(atom.text)) {
    if (current !== "" && measureText(current + segment, method).length > budget) {
      pieces.push({
        ...atom,
        text: current,
        ...(pieces.length > 0 ? { before: "", startsParagraph: false, startsSentence: false } : {}),
      });
      current = "";
    }
    current += segment;
  }
  if (current !== "") {
    pieces.push({
      ...atom,
      text: current,
      ...(pieces.length > 0 ? { before: "", startsParagraph: false, startsSentence: false } : {}),
    });
  }
  return pieces;
}
