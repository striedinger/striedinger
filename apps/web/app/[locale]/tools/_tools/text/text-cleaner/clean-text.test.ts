import { describe, expect, it } from "vitest";

import { createSeededRandom } from "../shared/seeded-random";
import {
  cleanText,
  defaultCleaningOptions,
  straightenPunctuation,
  typesetPunctuation,
  type CleaningOperationId,
  type CleaningOptions,
} from "./clean-text";

const context = {
  locale: "en",
  random: createSeededRandom(42),
  stripHtml(html: string) {
    return html.replaceAll(/<[^>]*>/g, "");
  },
};

function run(
  text: string,
  operations: CleaningOperationId[],
  options: Partial<CleaningOptions> = {},
) {
  return cleanText(
    text,
    operations.map(function enable(id) {
      return { id, enabled: true };
    }),
    { ...defaultCleaningOptions, ...options },
    context,
  );
}

describe("cleanText", function () {
  it("applies steps in order", function () {
    expect(run("  b \n a\n\n b", ["trim", "removeEmpty", "dedupe", "sort"])).toBe("a\nb");
    expect(run("b\na\nb", ["sort", "lineNumbers"])).toBe("1. a\n2. b\n3. b");
    expect(run("b\na\nb", ["lineNumbers", "sort"])).toBe("1. b\n2. a\n3. b");
  });

  it("skips disabled steps", function () {
    expect(
      cleanText("b\na", [{ id: "sort", enabled: false }], defaultCleaningOptions, context),
    ).toBe("b\na");
  });

  it("removes duplicates case-insensitively when asked, keeping the first", function () {
    expect(run("Apple\napple\nPear", ["dedupe"])).toBe("Apple\napple\nPear");
    expect(run("Apple\napple\nPear", ["dedupe"], { dedupeIgnoreCase: true })).toBe("Apple\nPear");
  });

  it("sorts naturally, by length, and descending", function () {
    expect(run("item 10\nitem 2\nitem 1", ["sort"], { sortMethod: "natural" })).toBe(
      "item 1\nitem 2\nitem 10",
    );
    expect(run("ccc\na\nbb", ["sort"], { sortMethod: "length", sortDirection: "descending" })).toBe(
      "ccc\nbb\na",
    );
  });

  it("shuffles without losing lines", function () {
    const lines = ["a", "b", "c", "d", "e", "f"];
    const shuffled = run(lines.join("\n"), ["shuffle"]).split("\n");
    expect(shuffled.toSorted()).toEqual(lines);
  });

  it("collapses spaces, strips tags, and removes invisible characters", function () {
    expect(run("a   b\t\tc", ["collapseSpaces"])).toBe("a b c");
    expect(run("<p>Hi <b>there</b></p>", ["stripHtml"])).toBe("Hi there");
    expect(run("zero\u200Bwidth\uFEFF", ["removeInvisible"])).toBe("zerowidth");
  });

  it("joins lines and adds or removes numbers", function () {
    expect(run(" a \n\nb", ["joinLines"], { joinSeparator: "comma" })).toBe("a, b");
    const padded = run(
      Array.from({ length: 10 }, (_, index) => `l${index}`).join("\n"),
      ["lineNumbers"],
      {
        lineNumberFormat: "padded",
      },
    );
    expect(padded.split("\n")[0]).toBe("01 l0");
    expect(run("1. a\n2\tb\n10) c", ["lineNumbers"], { lineNumberAction: "remove" })).toBe(
      "a\nb\nc",
    );
  });
});

describe("punctuation", function () {
  it("straightens and typesets quotes, dashes, and ellipses", function () {
    expect(straightenPunctuation("“Don’t” — wait…")).toBe('"Don\'t" - wait...');
    expect(typesetPunctuation('"Don\'t" -- wait...')).toBe("“Don’t” — wait…");
  });
});
