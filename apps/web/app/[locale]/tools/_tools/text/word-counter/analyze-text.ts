import { getStopWords } from "./stop-words";

export interface TextStatistics {
  averageSentenceLength: number;
  averageWordLength: number;
  blankLines: number;
  bytes: number;
  characters: number;
  charactersWithoutSpaces: number;
  lines: number;
  longestLine: number;
  paragraphs: number;
  sentences: number;
  words: number;
}

interface Readability {
  gradeLevel: number;
  readingEase: number;
}

interface KeywordFrequency {
  count: number;
  /** Share of all words, from 0 to 1. */
  density: number;
  word: string;
}

interface DoubledWord {
  /** Zero-based character offset of the second occurrence. */
  index: number;
  /** One-based line number. */
  line: number;
  word: string;
}

interface RepeatedPhrase {
  count: number;
  phrase: string;
  wordCount: number;
}

export interface TextInsights {
  doubledWords: DoubledWord[];
  keywords: KeywordFrequency[];
  readability: Readability | undefined;
  repeatedPhrases: RepeatedPhrase[];
}

interface WordToken {
  index: number;
  /** Whether only whitespace separates this word from the previous one. */
  isAdjacent: boolean;
  word: string;
}

const encoder = new TextEncoder();
const maximumPhraseWords = 30_000;

const segmenters = new Map<string, Intl.Segmenter>();

function getSegmenter(locale: string, granularity: "grapheme" | "word" | "sentence") {
  const key = `${locale}|${granularity}`;
  let segmenter = segmenters.get(key);
  if (!segmenter) {
    segmenter = new Intl.Segmenter(locale, { granularity });
    segmenters.set(key, segmenter);
  }
  return segmenter;
}

function graphemeLength(text: string, locale: string) {
  if (/^[\u0020-\u007E]*$/.test(text)) return text.length;
  const iterator = getSegmenter(locale, "grapheme").segment(text)[Symbol.iterator]();
  let count = 0;
  while (!iterator.next().done) count += 1;
  return count;
}

function getWordTokens(text: string, locale: string) {
  const tokens: WordToken[] = [];
  let isAdjacent = false;
  for (const segment of getSegmenter(locale, "word").segment(text)) {
    if (segment.isWordLike) {
      tokens.push({ index: segment.index, isAdjacent, word: segment.segment });
      isAdjacent = true;
    } else if (segment.segment.trim() !== "") {
      isAdjacent = false;
    }
  }
  return tokens;
}

function countSentences(text: string, locale: string) {
  let count = 0;
  for (const segment of getSegmenter(locale, "sentence").segment(text)) {
    if (/[\p{L}\p{N}]/u.test(segment.segment)) count += 1;
  }
  return count;
}

/** Counts words, characters, bytes, sentences, paragraphs, and lines. */
export function countTextStatistics(text: string, locale: string): TextStatistics {
  const words = getWordTokens(text, locale);
  const lines = text === "" ? [] : text.split(/\r\n|\r|\n/);
  const sentences = countSentences(text, locale);
  const characters = graphemeLength(text, locale);
  const wordCharacters = words.reduce(function addLength(total, token) {
    return total + graphemeLength(token.word, locale);
  }, 0);

  return {
    averageSentenceLength: sentences ? words.length / sentences : 0,
    averageWordLength: words.length ? wordCharacters / words.length : 0,
    blankLines: lines.filter(function isBlank(line) {
      return line.trim() === "";
    }).length,
    bytes: encoder.encode(text).length,
    characters,
    charactersWithoutSpaces: graphemeLength(text.replaceAll(/\s/gu, ""), locale),
    lines: lines.length,
    longestLine: Math.max(
      0,
      ...lines.map(function measureLine(line) {
        return graphemeLength(line, locale);
      }),
    ),
    paragraphs: text.split(/(?:\r?\n|\r)\s*(?:\r?\n|\r)/).filter(function hasText(paragraph) {
      return paragraph.trim() !== "";
    }).length,
    sentences,
    words: words.length,
  };
}

/** Estimates English syllables from vowel groups, ignoring a silent final e. */
function countSyllables(word: string) {
  const letters = word.toLowerCase().replaceAll(/[^a-z]/g, "");
  if (letters.length <= 3) return letters ? 1 : 0;
  const trimmed = letters
    .replace(/(?:[^laeiouy]es|[^laeiouy]ed|[^laeiouy]e)$/, "")
    .replace(/^y/, "");
  return Math.max(1, trimmed.match(/[aeiouy]{1,2}/g)?.length ?? 0);
}

function measureReadability(
  words: readonly WordToken[],
  sentences: number,
): Readability | undefined {
  const latinWords = words.filter(function isLatin(token) {
    return /^[a-z'’-]+$/i.test(token.word);
  });
  if (sentences === 0 || latinWords.length < 3 || latinWords.length < words.length * 0.8)
    return undefined;
  const syllables = latinWords.reduce(function addSyllables(total, token) {
    return total + countSyllables(token.word);
  }, 0);
  const wordsPerSentence = latinWords.length / sentences;
  const syllablesPerWord = syllables / latinWords.length;
  return {
    gradeLevel: 0.39 * wordsPerSentence + 11.8 * syllablesPerWord - 15.59,
    readingEase: 206.835 - 1.015 * wordsPerSentence - 84.6 * syllablesPerWord,
  };
}

function isMeaningfulWord(word: string, stopWords: ReadonlySet<string>) {
  if (stopWords.has(word) || /^\p{N}+$/u.test(word)) return false;
  return word.length > 1 || /[^\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}]/u.test(word);
}

function countKeywords(words: readonly string[], stopWords: ReadonlySet<string>) {
  const counts = new Map<string, number>();
  for (const word of words) {
    if (isMeaningfulWord(word, stopWords)) counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return [...counts]
    .filter(function isRepeated([, count]) {
      return count > 1;
    })
    .toSorted(function byCount(first, second) {
      return second[1] - first[1] || first[0].localeCompare(second[0]);
    })
    .slice(0, 12)
    .map(function toKeyword([word, count]) {
      return { count, density: count / words.length, word };
    });
}

function findDoubledWords(text: string, tokens: readonly WordToken[], locale: string) {
  const doubled: DoubledWord[] = [];
  let line = 1;
  let lineCursor = 0;
  tokens.forEach(function checkToken(token, position) {
    const previous = tokens[position - 1];
    if (
      !previous ||
      !token.isAdjacent ||
      /^\p{N}+$/u.test(token.word) ||
      previous.word.toLocaleLowerCase(locale) !== token.word.toLocaleLowerCase(locale)
    ) {
      return;
    }
    for (; lineCursor < token.index; lineCursor += 1) {
      if (text[lineCursor] === "\n") line += 1;
    }
    doubled.push({ index: token.index, line, word: token.word });
  });
  return doubled;
}

function findRepeatedPhrases(words: readonly string[], stopWords: ReadonlySet<string>) {
  const limited = words.slice(0, maximumPhraseWords);
  const phrases: RepeatedPhrase[] = [];
  for (let size = 5; size >= 2; size -= 1) {
    const counts = new Map<string, number>();
    for (let start = 0; start + size <= limited.length; start += 1) {
      const gram = limited.slice(start, start + size);
      if (
        gram.every(function isStopWord(word) {
          return stopWords.has(word);
        })
      ) {
        continue;
      }
      const phrase = gram.join(" ");
      counts.set(phrase, (counts.get(phrase) ?? 0) + 1);
    }
    for (const [phrase, count] of counts) {
      if (count < 2) continue;
      const isCovered = phrases.some(function containsPhrase(longer) {
        return longer.count === count && ` ${longer.phrase} `.includes(` ${phrase} `);
      });
      if (!isCovered) phrases.push({ count, phrase, wordCount: size });
    }
  }
  return phrases
    .toSorted(function byFrequency(first, second) {
      return second.count - first.count || second.wordCount - first.wordCount;
    })
    .slice(0, 15);
}

/** Finds readability, frequent keywords, doubled words, and repeated phrases. */
export function analyzeTextInsights(text: string, locale: string): TextInsights {
  const tokens = getWordTokens(text, locale);
  const lowerWords = tokens.map(function lowercase(token) {
    return token.word.toLocaleLowerCase(locale);
  });
  const stopWords = getStopWords(locale);
  return {
    doubledWords: findDoubledWords(text, tokens, locale).slice(0, 100),
    keywords: countKeywords(lowerWords, stopWords),
    readability: measureReadability(tokens, countSentences(text, locale)),
    repeatedPhrases: findRepeatedPhrases(lowerWords, stopWords),
  };
}
