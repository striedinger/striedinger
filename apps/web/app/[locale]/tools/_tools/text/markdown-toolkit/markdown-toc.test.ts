import { describe, expect, it } from "vitest";

import {
  buildTableOfContents,
  createGithubAnchor,
  findMarkdownHeadings,
  insertTableOfContents,
} from "./markdown-toc";

describe("createGithubAnchor", function () {
  it("matches GitHub's anchors, including duplicate suffixes", function () {
    const occurrences = new Map<string, number>();
    expect(createGithubAnchor("Hello, World!", occurrences)).toBe("hello-world");
    expect(createGithubAnchor("Hello World", occurrences)).toBe("hello-world-1");
    expect(createGithubAnchor("Hello World", occurrences)).toBe("hello-world-2");
    expect(createGithubAnchor("API `v2` & [Docs](https://x.y)", occurrences)).toBe("api-v2--docs");
    expect(createGithubAnchor("Größe_Übersicht", occurrences)).toBe("größe_übersicht");
    expect(createGithubAnchor("日本語 見出し", occurrences)).toBe("日本語-見出し");
  });

  it("does not reuse an anchor that a later heading already took", function () {
    const occurrences = new Map<string, number>();
    expect(createGithubAnchor("a-1", occurrences)).toBe("a-1");
    expect(createGithubAnchor("a", occurrences)).toBe("a");
    expect(createGithubAnchor("a", occurrences)).toBe("a-2");
  });
});

const sample = [
  "---",
  "title: Front",
  "---",
  "# Title",
  "",
  "## Install",
  "```sh",
  "# not a heading",
  "```",
  "### Options ###",
  "Usage",
  "-----",
  "## Install",
].join("\n");

describe("table of contents", function () {
  it("finds ATX and setext headings outside code and front matter", function () {
    expect(
      findMarkdownHeadings(sample).map(function summarize(heading) {
        return `${heading.level}:${heading.text}:${heading.anchor}:${heading.line}`;
      }),
    ).toEqual([
      "1:Title:title:4",
      "2:Install:install:6",
      "3:Options:options:10",
      "2:Usage:usage:11",
      "2:Install:install-1:13",
    ]);
  });

  it("nests bullets and numbers by level within the depth limit", function () {
    expect(
      buildTableOfContents(sample, { includeTitle: false, maxDepth: 3, style: "bullet" }),
    ).toBe(
      [
        "- [Install](#install)",
        "  - [Options](#options)",
        "- [Usage](#usage)",
        "- [Install](#install-1)",
      ].join("\n"),
    );
    expect(
      buildTableOfContents(sample, { includeTitle: true, maxDepth: 2, style: "numbered" }),
    ).toBe(
      [
        "1. [Title](#title)",
        "   1. [Install](#install)",
        "   2. [Usage](#usage)",
        "   3. [Install](#install-1)",
      ].join("\n"),
    );
  });

  it("inserts the list after front matter", function () {
    expect(insertTableOfContents("---\na: 1\n---\n# Doc", "- [Doc](#doc)")).toBe(
      "---\na: 1\n---\n\n- [Doc](#doc)\n\n# Doc",
    );
  });
});
