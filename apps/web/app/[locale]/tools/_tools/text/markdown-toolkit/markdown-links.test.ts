import { describe, expect, it } from "vitest";

import { extractMarkdownLinks, toCsv } from "./markdown-links";

describe("extractMarkdownLinks", function () {
  it("finds links, images, autolinks, references, and definitions with lines", function () {
    const markdown = [
      'See [the docs](https://example.com/docs "Docs") and ![logo](./logo.png).',
      "[![badge](https://img.shields.io/x.svg)](https://example.com/ci)",
      "Read [the guide][guide], [Missing][nope], and [guide].",
      "Visit <https://example.org> or https://example.com/docs.",
      "`[not](a-link)`",
      "```",
      "[also not](code)",
      "```",
      '<a href="https://html.example">HTML</a>',
      "[guide]: https://example.com/guide",
    ].join("\n");
    const entries = extractMarkdownLinks(markdown);
    expect(
      entries.map(function summarize(entry) {
        return [
          entry.kind,
          entry.text,
          entry.url,
          entry.line,
          entry.isBroken,
          entry.isDuplicate,
        ].join("|");
      }),
    ).toEqual([
      "image|logo|./logo.png|1|false|false",
      "link|the docs|https://example.com/docs|1|false|true",
      "image|badge|https://img.shields.io/x.svg|2|false|false",
      "link|badge|https://example.com/ci|2|false|false",
      "reference|the guide|https://example.com/guide|3|false|true",
      "reference|Missing||3|true|false",
      "reference|guide|https://example.com/guide|3|false|true",
      "autolink|https://example.org|https://example.org|4|false|false",
      "autolink|https://example.com/docs|https://example.com/docs|4|false|true",
      "link|HTML|https://html.example|9|false|false",
      "definition|guide|https://example.com/guide|10|false|false",
    ]);
  });
});

describe("toCsv", function () {
  it("quotes fields that need it", function () {
    expect(
      toCsv([
        ["Type", "Text"],
        ["link", 'say "hi", ok'],
      ]),
    ).toBe('Type,Text\r\nlink,"say ""hi"", ok"');
  });
});
