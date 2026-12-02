import { describe, expect, it } from "vitest";

import type { RegexRequest } from "./regex-run";

import { explainRegex } from "./regex-explain";
import { regexLibrary } from "./regex-library";
import { escapeRegex, runRegex } from "./regex-run";

function request(overrides: Partial<RegexRequest>): RegexRequest {
  return {
    extractGroup: "0",
    flags: "g",
    mode: "match",
    pattern: "",
    replacement: "",
    sortExtracted: false,
    text: "",
    uniqueExtracted: false,
    ...overrides,
  };
}

function okResult(overrides: Partial<RegexRequest>) {
  const result = runRegex(request(overrides));
  if (result.status !== "ok") throw new Error(result.message);
  return result;
}

function tokenSummary(pattern: string) {
  return explainRegex(pattern).map(function summarize(token) {
    return [token.kind, token.source, token.value, token.lazy];
  });
}

describe("runRegex", () => {
  it("lists every match with positions and groups", () => {
    const result = okResult({ pattern: String.raw`(?<key>\w+)=(\d+)`, text: "a=1, bb=22" });
    expect(result.matchCount).toBe(2);
    expect(result.matches.map((match) => [match.index, match.end, match.value])).toStrictEqual([
      [0, 3, "a=1"],
      [5, 10, "bb=22"],
    ]);
    expect(result.matches[1]?.groups).toStrictEqual(["bb", "22"]);
    expect(result.matches[1]?.named).toStrictEqual([["key", "bb"]]);
  });

  it("returns only the first match without the global flag", () => {
    expect(okResult({ pattern: "a", flags: "", text: "aaa" }).matchCount).toBe(1);
  });

  it("does not loop forever on empty matches", () => {
    expect(okResult({ pattern: "x*", text: "abc" }).matchCount).toBe(4);
    expect(okResult({ pattern: "", flags: "gu", text: "😀😀" }).matchCount).toBe(3);
  });

  it("reports group ranges with the d flag", () => {
    const result = okResult({ pattern: "(b)", flags: "gd", text: "abc" });
    expect(result.matches[0]?.groupRanges).toStrictEqual([[1, 2]]);
  });

  it("reports unmatched optional groups as null", () => {
    expect(okResult({ pattern: "a(b)?", text: "a" }).matches[0]?.groups).toStrictEqual([null]);
  });

  it("replaces with numbered and named references", () => {
    const result = okResult({
      mode: "replace",
      pattern: String.raw`(?<first>\w+) (\w+)`,
      replacement: "$2, $<first>",
      text: "Ada Lovelace",
    });
    expect(result.output).toBe("Lovelace, Ada");
  });

  it("splits text, keeping captured separators", () => {
    expect(
      okResult({ mode: "split", pattern: String.raw`\s*([,;])\s*`, text: "a , b;c" }).parts,
    ).toStrictEqual(["a", ",", "b", ";", "c"]);
  });

  it("extracts a group, unique and sorted", () => {
    const result = okResult({
      mode: "extract",
      flags: "",
      pattern: String.raw`(?<word>[a-z]+)\d`,
      extractGroup: "word",
      text: "pear1 apple2 pear3",
      uniqueExtracted: true,
      sortExtracted: true,
    });
    expect(result.output).toBe("apple\npear");
  });

  it("reports invalid patterns", () => {
    expect(runRegex(request({ pattern: "(" })).status).toBe("error");
  });

  it("caps the listed matches but keeps counting", () => {
    const result = okResult({ pattern: "a", text: "a".repeat(1_500) });
    expect(result.matches).toHaveLength(1_000);
    expect(result.matchCount).toBe(1_500);
    expect(result.truncated).toBe(true);
  });
});

describe("escapeRegex", () => {
  it("matches the escaped text literally", () => {
    const text = String.raw`1+1=2? (a|b) [x] {3} ^$ \ . * /-`;
    expect(new RegExp(`^${escapeRegex(text)}$`, "u").test(text)).toBe(true);
  });
});

describe("explainRegex", () => {
  it("explains anchors, classes, groups, and quantifiers", () => {
    expect(tokenSummary(String.raw`^(?<id>[^\d]+)\d{2,4}?$`)).toStrictEqual([
      ["start", "^", "", false],
      ["group-named", "(?<id>", "id", false],
      ["class-negated", String.raw`[^\d]`, String.raw`\d`, false],
      ["quantifier-plus", "+", "", false],
      ["group-close", ")", "", false],
      ["digit", String.raw`\d`, "", false],
      ["quantifier-range", "{2,4}?", "2", true],
      ["end", "$", "", false],
    ]);
  });

  it("numbers capturing groups and recognizes lookarounds and escapes", () => {
    expect(tokenSummary(String.raw`(a)(?:b)(?<=c)(d)\2\k<x>\u{1F600}\p{L}\.`)).toStrictEqual([
      ["group-capture", "(", "1", false],
      ["literal", "a", "a", false],
      ["group-close", ")", "", false],
      ["group-non-capturing", "(?:", "", false],
      ["literal", "b", "b", false],
      ["group-close", ")", "", false],
      ["group-lookbehind", "(?<=", "", false],
      ["literal", "c", "c", false],
      ["group-close", ")", "", false],
      ["group-capture", "(", "2", false],
      ["literal", "d", "d", false],
      ["group-close", ")", "", false],
      ["backreference", String.raw`\2`, "2", false],
      ["named-backreference", String.raw`\k<x>`, "x", false],
      ["unicode", String.raw`\u{1F600}`, "U+1F600", false],
      ["property", String.raw`\p{L}`, "L", false],
      ["escaped", String.raw`\.`, ".", false],
    ]);
  });

  it("covers the whole pattern", () => {
    const pattern = String.raw`[\]a]{3}|x+?.`;
    const covered = explainRegex(pattern)
      .map((token) => token.source)
      .join("");
    expect(covered).toBe(pattern);
  });
});

describe("regexLibrary", () => {
  it.each(regexLibrary)("$label compiles and matches its sample", (entry) => {
    expect(new RegExp(entry.pattern, entry.flags).test(entry.sample)).toBe(true);
  });
});
