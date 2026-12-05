import { describe, expect, it } from "vitest";

import { findMatches, matchCase, runFindReplace, type FindOptions } from "./search-text";

const plain: FindOptions = {
  caseSensitive: false,
  dotAll: false,
  multiline: false,
  useRegex: false,
  wholeWord: false,
};

function replaceAll(
  text: string,
  query: string,
  replacement: string,
  options: Partial<FindOptions> = {},
  preserveCase = false,
) {
  return runFindReplace({
    id: 1,
    options: { ...plain, ...options },
    preserveCase,
    query,
    replacement,
    text,
  }).output;
}

describe("find and replace", function () {
  it("treats plain queries literally and ignores case by default", function () {
    expect(replaceAll("a.b A.B axb", "a.b", "x")).toBe("x x axb");
    expect(replaceAll("a.b A.B", "a.b", "x", { caseSensitive: true })).toBe("x A.B");
    expect(replaceAll("cost $5", "$5", "$1")).toBe("cost $1");
  });

  it("matches whole words in any script", function () {
    expect(replaceAll("cat category cat", "cat", "dog", { wholeWord: true })).toBe(
      "dog category dog",
    );
    expect(replaceAll("über überall", "über", "x", { wholeWord: true })).toBe("x überall");
  });

  it("expands groups in regex replacements", function () {
    expect(
      replaceAll("2024-05-06", String.raw`(\d+)-(\d+)-(\d+)`, "$3/$2/$1", { useRegex: true }),
    ).toBe("06/05/2024");
    expect(
      replaceAll(
        "John Smith",
        String.raw`(?<first>\w+) (?<last>\w+)`,
        "$<last>, $<first> ($&) $$",
        { useRegex: true },
      ),
    ).toBe("Smith, John (John Smith) $");
  });

  it("uses line anchors only in multiline mode", function () {
    expect(replaceAll("a\na", "^a", "b", { useRegex: true })).toBe("b\na");
    expect(replaceAll("a\na", "^a", "b", { useRegex: true, multiline: true })).toBe("b\nb");
  });

  it("preserves the case of each match", function () {
    expect(replaceAll("Hello HELLO hello", "hello", "goodbye", {}, true)).toBe(
      "Goodbye GOODBYE goodbye",
    );
    expect(matchCase("x", "123")).toBe("x");
  });

  it("reports invalid patterns and handles empty matches", function () {
    expect(findMatches("abc", "(", { ...plain, useRegex: true }).status).toBe("invalid");
    expect(findMatches("ab", "x*", { ...plain, useRegex: true })).toMatchObject({
      status: "found",
      total: 3,
    });
  });
});
