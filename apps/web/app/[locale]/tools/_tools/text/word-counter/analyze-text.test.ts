import { describe, expect, it } from "vitest";

import { analyzeTextInsights, countTextStatistics } from "./analyze-text";

describe("countTextStatistics", function () {
  it("counts words, characters, bytes, sentences, paragraphs, and lines", function () {
    const stats = countTextStatistics("Hello world. How are you?\n\nFine, thanks!", "en");
    expect(stats).toMatchObject({
      blankLines: 1,
      characters: 40,
      charactersWithoutSpaces: 33,
      lines: 3,
      longestLine: 25,
      paragraphs: 2,
      sentences: 3,
      words: 7,
    });
    expect(countTextStatistics("", "en")).toMatchObject({ characters: 0, lines: 0, words: 0 });
  });

  it("segments Chinese and Japanese words and counts graphemes and UTF-8 bytes", function () {
    const chinese = countTextStatistics("你好世界，今天天气很好。", "zh");
    expect(chinese.words).toBe(5);
    expect(chinese.characters).toBe(12);
    expect(chinese.bytes).toBe(36);
    expect(chinese.sentences).toBe(1);
    expect(countTextStatistics("今日は良い天気です", "ja").words).toBeGreaterThan(2);
    expect(countTextStatistics("👍🏽 ok", "en")).toMatchObject({ characters: 4, words: 1 });
  });
});

describe("analyzeTextInsights", function () {
  it("finds doubled words with their lines", function () {
    expect(analyzeTextInsights("This is the\nthe end. Is is", "en").doubledWords).toEqual([
      { index: 12, line: 2, word: "the" },
      { index: 24, line: 2, word: "is" },
    ]);
  });

  it("finds repeated phrases and keywords without stop words", function () {
    const insights = analyzeTextInsights(
      "The quick brown fox jumps. The quick brown fox sleeps. Foxes like the quick brown fox.",
      "en",
    );
    expect(insights.repeatedPhrases[0]).toEqual({
      count: 3,
      phrase: "the quick brown fox",
      wordCount: 4,
    });
    expect(insights.keywords.map((keyword) => keyword.word)).toEqual(["brown", "fox", "quick"]);
  });

  it("scores readability for English only", function () {
    const english = analyzeTextInsights(
      "The cat sat on the mat. It was a sunny day.",
      "en",
    ).readability;
    expect(english?.readingEase).toBeGreaterThan(90);
    expect(analyzeTextInsights("你好世界。今天天气很好。", "zh").readability).toBeUndefined();
  });
});
