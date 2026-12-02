import { describe, expect, it } from "vitest";

import { createSeededRandom } from "../shared/seeded-random";
import { generateLorem, type LoremOptions } from "./generate-lorem";

const base: LoremOptions = {
  count: 3,
  format: "plain",
  startWithLorem: true,
  unit: "paragraphs",
  wordSet: "classic",
};

function generate(options: Partial<LoremOptions>) {
  return generateLorem({ ...base, ...options }, createSeededRandom(7));
}

describe("generateLorem", function () {
  it("starts with the classic opening and makes the requested paragraphs", function () {
    const text = generate({});
    expect(text.startsWith("Lorem ipsum dolor sit amet, consectetur adipiscing elit")).toBe(true);
    expect(text.split("\n\n")).toHaveLength(3);
  });

  it("makes exact word and sentence counts", function () {
    expect(generate({ count: 5, unit: "words" })).toBe("Lorem ipsum dolor sit amet");
    expect(generate({ count: 25, unit: "words", wordSet: "random" }).split(" ")).toHaveLength(25);
    expect(
      generate({ count: 4, unit: "sentences", startWithLorem: false }).match(/\./g),
    ).toHaveLength(4);
  });

  it("writes HTML paragraphs and lists, and Markdown lists", function () {
    expect(generate({ count: 2, format: "html" }).match(/<p>/g)).toHaveLength(2);
    const list = generate({ count: 3, format: "html", unit: "items" });
    expect(list.startsWith("<ul>\n  <li>Lorem ipsum")).toBe(true);
    expect(list.match(/<li>/g)).toHaveLength(3);
    expect(
      generate({ count: 2, format: "markdown", unit: "items" }).split("\n")[1]?.startsWith("- "),
    ).toBe(true);
  });

  it("is repeatable for a seed and caps the count", function () {
    expect(generate({ wordSet: "random" })).toBe(generate({ wordSet: "random" }));
    expect(generate({ count: 10_000, unit: "items" }).split("\n")).toHaveLength(500);
  });
});
