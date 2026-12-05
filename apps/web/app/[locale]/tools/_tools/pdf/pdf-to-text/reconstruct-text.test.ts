import { describe, expect, it } from "vitest";

import {
  countWords,
  estimateReadingMinutes,
  groupLines,
  groupParagraphs,
  toHtml,
  toPlainText,
  type PositionedText,
} from "./reconstruct-text";

function run(text: string, x: number, y: number, fontSize = 10): PositionedText {
  return { fontSize, text, width: text.length * fontSize * 0.5, x, y };
}

const items = [
  run("Annual Report", 72, 760, 20),
  run("Sales grew", 72, 720),
  run("strongly", 125, 720),
  run("this year and", 72, 708),
  run("profits too.", 72, 696),
  run("Costs fell.", 72, 660),
];

describe("text reconstruction", function () {
  it("joins runs on a baseline and adds spaces at visible gaps", function () {
    expect(
      groupLines(items).map(function getText(line) {
        return line.text;
      }),
    ).toEqual([
      "Annual Report",
      "Sales grew strongly",
      "this year and",
      "profits too.",
      "Costs fell.",
    ]);
  });

  it("splits paragraphs at wide gaps and font changes", function () {
    expect(groupParagraphs(groupLines(items))).toEqual([
      { fontSize: 20, lines: ["Annual Report"] },
      { fontSize: 10, lines: ["Sales grew strongly", "this year and", "profits too."] },
      { fontSize: 10, lines: ["Costs fell."] },
    ]);
  });

  it("writes plain text with page labels and reflowed paragraphs", function () {
    const pages = [groupParagraphs(groupLines(items))];
    expect(toPlainText(pages, { pageSeparator: "— {number} —", reflow: true })).toBe(
      "— 1 —\n\nAnnual Report\n\nSales grew strongly this year and profits too.\n\nCosts fell.",
    );
  });

  it("mends words hyphenated across lines", function () {
    const pages = [[{ fontSize: 10, lines: ["an exam-", "ple of text"] }]];
    expect(toPlainText(pages, { pageSeparator: undefined, reflow: true })).toBe(
      "an example of text",
    );
  });

  it("marks larger short blocks as headings and escapes HTML", function () {
    const html = toHtml(
      [
        [
          { fontSize: 20, lines: ["Title"] },
          { fontSize: 10, lines: ["a < b & c, with enough body text"] },
        ],
      ],
      { pageLabel: undefined, title: "Doc" },
    );
    expect(html).toContain("<h1>Title</h1>");
    expect(html).toContain("<p>a &lt; b &amp; c, with enough body text</p>");
  });

  it("counts words, including Japanese, and estimates reading time", function () {
    expect(countWords("Hello, world! It's 2024.")).toBe(4);
    expect(countWords("日本語の文章です")).toBeGreaterThan(1);
    expect(estimateReadingMinutes(0)).toBe(0);
    expect(estimateReadingMinutes(460)).toBe(2);
  });
});
