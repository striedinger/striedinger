import { describe, expect, it } from "vitest";

import { formatMarkdown, type MarkdownFormatOptions } from "./format-markdown";

const options: MarkdownFormatOptions = {
  alignTables: true,
  atxHeadings: true,
  blankLinesAroundBlocks: true,
  bullet: "-",
  collapseBlankLines: true,
  emphasis: "*",
  renumberLists: true,
  trimTrailingSpaces: true,
};

describe("formatMarkdown", function () {
  it("normalizes headings, bullets, emphasis, and blank lines", function () {
    const input = [
      "Title",
      "=====",
      "Intro with __strong__ and _em_ and snake_case_name.   ",
      "* one",
      "+ two",
      "##   Section ##",
      "",
      "",
      "",
      "text",
    ].join("\n");
    expect(formatMarkdown(input, options)).toBe(
      [
        "# Title",
        "",
        "Intro with **strong** and *em* and snake_case_name.",
        "",
        "- one",
        "- two",
        "",
        "## Section",
        "",
        "text",
        "",
      ].join("\n"),
    );
  });

  it("renumbers ordered lists per level and keeps the start number", function () {
    const input = ["3. a", "3. b", "   1. x", "   1. y", "3. c"].join("\n");
    expect(formatMarkdown(input, options)).toBe(
      ["3. a", "4. b", "   1. x", "   2. y", "5. c", ""].join("\n"),
    );
  });

  it("pads table columns to their alignment", function () {
    const input = ["| Name | Qty |", "|:-|-:|", "| apple | 3 |", "| fig | 12 |"].join("\n");
    expect(formatMarkdown(input, options)).toBe(
      ["| Name  | Qty |", "| :---- | --: |", "| apple |   3 |", "| fig   |  12 |", ""].join("\n"),
    );
  });

  it("leaves fenced code untouched and keeps hard line breaks", function () {
    const input = [
      "line one  ",
      "line two",
      "```js",
      "const a = 1;   ",
      "* not a list",
      "```",
      "after",
    ].join("\n");
    expect(formatMarkdown(input, options)).toBe(
      [
        "line one  ",
        "line two",
        "",
        "```js",
        "const a = 1;   ",
        "* not a list",
        "```",
        "",
        "after",
        "",
      ].join("\n"),
    );
  });
});
