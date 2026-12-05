export const textCases = [
  "upper",
  "lower",
  "title",
  "sentence",
  "camel",
  "pascal",
  "snake",
  "kebab",
  "constant",
  "dot",
  "path",
  "slug",
] as const;

export type TextCase = (typeof textCases)[number];

const minorTitleWords = new Set([
  "a",
  "an",
  "and",
  "as",
  "at",
  "but",
  "by",
  "for",
  "in",
  "nor",
  "of",
  "on",
  "or",
  "the",
  "to",
  "up",
  "via",
]);

/** Converts text to a case, line by line so lists keep their shape. */
export function convertCase(text: string, textCase: TextCase) {
  return text
    .split("\n")
    .map(function convertLine(line) {
      return convertLineCase(line, textCase);
    })
    .join("\n");
}

function convertLineCase(line: string, textCase: TextCase) {
  switch (textCase) {
    case "upper":
      return line.toLocaleUpperCase();
    case "lower":
      return line.toLocaleLowerCase();
    case "title":
      return toTitleCase(line);
    case "sentence":
      return toSentenceCase(line);
    case "camel":
      return joinWords(splitWords(line), "", function capitalizeAfterFirst(word, index) {
        return index === 0 ? word.toLocaleLowerCase() : capitalize(word);
      });
    case "pascal":
      return joinWords(splitWords(line), "", capitalize);
    case "snake":
      return joinWords(splitWords(line), "_", lowercase);
    case "kebab":
      return joinWords(splitWords(line), "-", lowercase);
    case "constant":
      return joinWords(splitWords(line), "_", uppercase);
    case "dot":
      return joinWords(splitWords(line), ".", lowercase);
    case "path":
      return joinWords(splitWords(line), "/", lowercase);
    case "slug":
      return toSlug(line);
  }
}

/** Splits identifiers and prose into words: `parseHTTPResponse_v2` → parse, HTTP, Response, v2. */
function splitWords(text: string) {
  return (
    text
      .replaceAll(/(\p{Ll})(\p{Lu})/gu, "$1 $2")
      .replaceAll(/(\p{Lu})(\p{Lu}\p{Ll})/gu, "$1 $2")
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

function joinWords(
  words: readonly string[],
  separator: string,
  transform: (word: string, index: number) => string,
) {
  return words.map(transform).join(separator);
}

function capitalize(word: string) {
  return word.charAt(0).toLocaleUpperCase() + word.slice(1).toLocaleLowerCase();
}

function lowercase(word: string) {
  return word.toLocaleLowerCase();
}

function uppercase(word: string) {
  return word.toLocaleUpperCase();
}

function toTitleCase(line: string) {
  let wordIndex = 0;
  return line.replaceAll(/[\p{L}\p{N}][\p{L}\p{N}'’]*/gu, function titleWord(word) {
    const isFirst = wordIndex === 0;
    wordIndex += 1;
    const lower = word.toLocaleLowerCase();
    return !isFirst && minorTitleWords.has(lower) ? lower : capitalize(word);
  });
}

function toSentenceCase(line: string) {
  return line
    .toLocaleLowerCase()
    .replaceAll(
      /(^\s*|[.!?]\s+)(\p{L})/gu,
      function capitalizeSentence(_match, prefix: string, letter: string) {
        return prefix + letter.toLocaleUpperCase();
      },
    );
}

function toSlug(line: string) {
  return line
    .normalize("NFKD")
    .replaceAll(/\p{M}/gu, "")
    .toLocaleLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, "-")
    .replaceAll(/^-+|-+$/g, "");
}
