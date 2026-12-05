import { describe, expect, it } from "vitest";

import {
  applyMarkdownFormat,
  buildStandaloneHtml,
  countMarkdownWords,
  getDocumentTitle,
  type MarkdownFormat,
} from "./markdown-editing";

function format(text: string, start: number, end: number, markdownFormat: MarkdownFormat) {
  return applyMarkdownFormat(
    { selectionEnd: end, selectionStart: start, text },
    markdownFormat,
    "Column",
  );
}

describe("applyMarkdownFormat", function () {
  it("wraps and unwraps the selection", function () {
    const bold = format("make this bold", 10, 14, "bold");
    expect(bold).toEqual({ selectionEnd: 16, selectionStart: 12, text: "make this **bold**" });
    expect(format(bold.text, bold.selectionStart, bold.selectionEnd, "bold").text).toBe(
      "make this bold",
    );
    expect(format("ab", 1, 1, "italic")).toEqual({
      selectionEnd: 2,
      selectionStart: 2,
      text: "a**b",
    });
  });

  it("toggles list and quote prefixes on every selected line", function () {
    expect(format("one\ntwo", 0, 7, "numberedList").text).toBe("1. one\n2. two");
    expect(format("- one\n- two", 0, 11, "bulletList").text).toBe("one\ntwo");
    expect(format("a\nquote", 3, 3, "quote").text).toBe("a\n> quote");
  });

  it("cycles heading levels and inserts links and tables", function () {
    expect(format("Title", 0, 0, "heading").text).toBe("# Title");
    expect(format("### Title", 0, 0, "heading").text).toBe("Title");
    const link = format("see docs", 4, 8, "link");
    expect(link.text).toBe("see [docs](https://)");
    expect(link.text.slice(link.selectionStart, link.selectionEnd)).toBe("https://");
    expect(format("text", 4, 4, "table").text).toBe(
      "text\n\n| Column 1 | Column 2 |\n| --- | --- |\n|  |  |\n",
    );
  });

  it("fences multi-line code", function () {
    expect(format("a\nb", 0, 3, "code").text).toBe("```\na\nb\n```\n");
  });
});

describe("document helpers", function () {
  it("counts words without link targets", function () {
    expect(countMarkdownWords("# Hello [world](https://example.com/a/b) **now**", "en")).toBe(3);
  });

  it("builds an escaped standalone page and finds the title", function () {
    expect(getDocumentTitle("intro\n## The **Guide** ##")).toBe("The Guide");
    const page = buildStandaloneHtml("<p>x</p>", "<Title>", "en");
    expect(page).toContain("<title>&lt;Title&gt;</title>");
    expect(page).toContain('<html lang="en">');
  });
});
