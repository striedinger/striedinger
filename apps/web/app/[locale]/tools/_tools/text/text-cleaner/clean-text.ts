import { getCollator } from "../../../../../../lib/intl-cache";

export const cleaningOperationIds = [
  "removeInvisible",
  "stripHtml",
  "trim",
  "collapseSpaces",
  "quotes",
  "removeEmpty",
  "dedupe",
  "sort",
  "reverse",
  "shuffle",
  "joinLines",
  "lineNumbers",
] as const;

export type CleaningOperationId = (typeof cleaningOperationIds)[number];

export interface CleaningStep {
  enabled: boolean;
  id: CleaningOperationId;
}

type SortMethod = "alphabetical" | "natural" | "length";
type SortDirection = "ascending" | "descending";
type QuoteStyle = "straight" | "typographic";
type JoinSeparator = "space" | "none" | "comma";
type LineNumberAction = "add" | "remove";
type LineNumberFormat = "dot" | "tab" | "padded";

export interface CleaningOptions {
  dedupeIgnoreCase: boolean;
  joinSeparator: JoinSeparator;
  lineNumberAction: LineNumberAction;
  lineNumberFormat: LineNumberFormat;
  quoteStyle: QuoteStyle;
  sortDirection: SortDirection;
  sortMethod: SortMethod;
}

export interface CleaningContext {
  locale: string;
  random: () => number;
  /** Returns the text content of HTML; the browser passes a `DOMParser`-based implementation. */
  stripHtml: (html: string) => string;
}

export const defaultCleaningOptions: CleaningOptions = {
  dedupeIgnoreCase: false,
  joinSeparator: "space",
  lineNumberAction: "add",
  lineNumberFormat: "dot",
  quoteStyle: "straight",
  sortDirection: "ascending",
  sortMethod: "alphabetical",
};

const invisibleCharacterPattern =
  /[\u00AD\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
const horizontalSpacePattern = /[ \t\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]+/g;
const lineNumberPrefixPattern = /^\s*\d+(?:[.):]\s*|\t|\s+)/;
const joinSeparators: Readonly<Record<JoinSeparator, string>> = {
  comma: ", ",
  none: "",
  space: " ",
};

/** Splits text into lines, accepting LF, CRLF, and CR endings. */
export function splitLines(text: string) {
  return text === "" ? [] : text.split(/\r\n|\r|\n/);
}

/** Runs the enabled steps in order, each one receiving the previous step's output. */
export function cleanText(
  text: string,
  steps: readonly CleaningStep[],
  options: CleaningOptions,
  context: CleaningContext,
) {
  let result = text;
  for (const step of steps) {
    if (step.enabled) result = applyOperation(result, step.id, options, context);
  }
  return result;
}

function applyOperation(
  text: string,
  operation: CleaningOperationId,
  options: CleaningOptions,
  context: CleaningContext,
) {
  switch (operation) {
    case "removeInvisible":
      return text.replaceAll(invisibleCharacterPattern, "");
    case "stripHtml":
      return context.stripHtml(text);
    case "quotes":
      return options.quoteStyle === "straight"
        ? straightenPunctuation(text)
        : typesetPunctuation(text);
    case "joinLines":
      return splitLines(text)
        .map(function trimLine(line) {
          return line.trim();
        })
        .filter(Boolean)
        .join(joinSeparators[options.joinSeparator]);
    case "trim":
    case "collapseSpaces":
    case "removeEmpty":
    case "dedupe":
    case "sort":
    case "reverse":
    case "shuffle":
    case "lineNumbers":
      return transformLines(splitLines(text), operation, options, context).join("\n");
  }
}

function transformLines(
  lines: string[],
  operation: CleaningOperationId,
  options: CleaningOptions,
  context: CleaningContext,
) {
  switch (operation) {
    case "trim":
      return lines.map(function trimLine(line) {
        return line.trim();
      });
    case "collapseSpaces":
      return lines.map(function collapseLine(line) {
        return line.replaceAll(horizontalSpacePattern, " ");
      });
    case "removeEmpty":
      return lines.filter(function hasContent(line) {
        return line.trim() !== "";
      });
    case "dedupe":
      return removeDuplicateLines(lines, options.dedupeIgnoreCase, context.locale);
    case "sort":
      return sortLines(lines, options.sortMethod, options.sortDirection, context.locale);
    case "reverse":
      return lines.toReversed();
    case "shuffle":
      return shuffleLines(lines, context.random);
    case "lineNumbers":
      return options.lineNumberAction === "add"
        ? numberLines(lines, options.lineNumberFormat)
        : lines.map(function removeNumber(line) {
            return line.replace(lineNumberPrefixPattern, "");
          });
    case "removeInvisible":
    case "stripHtml":
    case "quotes":
    case "joinLines":
      return lines;
  }
}

function removeDuplicateLines(lines: readonly string[], ignoreCase: boolean, locale: string) {
  const seen = new Set<string>();
  return lines.filter(function isFirstOccurrence(line) {
    const key = ignoreCase ? line.toLocaleLowerCase(locale) : line;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function sortLines(
  lines: readonly string[],
  method: SortMethod,
  direction: SortDirection,
  locale: string,
) {
  const collator = getCollator(locale, { numeric: method === "natural", sensitivity: "variant" });
  const sign = direction === "ascending" ? 1 : -1;
  return lines.toSorted(function compareLines(first, second) {
    const lengthDifference =
      method === "length" ? Array.from(first).length - Array.from(second).length : 0;
    return sign * (lengthDifference || collator.compare(first, second));
  });
}

function shuffleLines(lines: readonly string[], random: () => number) {
  const shuffled = [...lines];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex] ?? "", shuffled[index] ?? ""];
  }
  return shuffled;
}

const lineNumberPrefixes: Readonly<
  Record<LineNumberFormat, (number: string, width: number) => string>
> = {
  dot(number) {
    return `${number}. `;
  },
  padded(number, width) {
    return `${number.padStart(width, "0")} `;
  },
  tab(number) {
    return `${number}\t`;
  },
};

function numberLines(lines: readonly string[], format: LineNumberFormat) {
  const width = String(lines.length).length;
  return lines.map(function prefixLine(line, index) {
    return lineNumberPrefixes[format](String(index + 1), width) + line;
  });
}

/** Replaces curly quotes, primes, dashes, and the ellipsis with their ASCII forms. */
export function straightenPunctuation(text: string) {
  return text
    .replaceAll(/[‘’‚‛′`]/g, "'")
    .replaceAll(/[“”„‟″«»]/g, '"')
    .replaceAll(/[–—―−]/g, "-")
    .replaceAll("…", "...");
}

/** Turns ASCII quotes, double hyphens, and three dots into typographic punctuation. */
export function typesetPunctuation(text: string) {
  return text
    .replaceAll("...", "…")
    .replaceAll("---", "—")
    .replaceAll(" -- ", " — ")
    .replaceAll("--", "–")
    .replaceAll(/(^|[\s([{—–-])"/gmu, "$1“")
    .replaceAll('"', "”")
    .replaceAll(/(^|[\s([{—–-])'/gmu, "$1‘")
    .replaceAll("'", "’");
}
