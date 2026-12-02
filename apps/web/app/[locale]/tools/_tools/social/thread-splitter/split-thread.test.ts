import { describe, expect, it } from "vitest";

import { measureText } from "../shared/text-length";
import { formatNumbering, splitThread, stripNumbering } from "./split-thread";

const sentence = "This sentence has exactly eight words in it.";
const longText = Array.from({ length: 30 }, function repeat(_, index) {
  return `${sentence} Number ${index + 1}.`;
}).join(" ");

describe("splitThread", function () {
  it.each([
    ["x", 280, "twitter"],
    ["threads", 500, "code-points"],
    ["bluesky", 300, "graphemes"],
    ["mastodon", 500, "mastodon"],
  ] as const)(
    "keeps every %s post, numbering included, within %i",
    function (platform, limit, method) {
      const posts = splitThread(longText, { platform, numbering: "thread", position: "end" });
      expect(posts.length).toBeGreaterThan(1);
      expect(
        posts.filter(function isTooLong(post) {
          return measureText(post, method).length > limit;
        }),
      ).toEqual([]);
    },
  );

  it("numbers posts with the final total", function () {
    const posts = splitThread(longText, { platform: "x", numbering: "slash", position: "end" });
    expect(posts[0]?.endsWith(` 1/${posts.length}`)).toBe(true);
    expect(posts.at(-1)?.endsWith(` ${posts.length}/${posts.length}`)).toBe(true);
    const prefixed = splitThread(longText, {
      platform: "x",
      numbering: "parentheses",
      position: "start",
    });
    expect(prefixed[1]?.startsWith(`(2/${prefixed.length}) `)).toBe(true);
  });

  it("never splits a word or a link", function () {
    const words = `${longText} https://example.com/a/really/long/path/that/should/stay/whole`.split(
      /\s+/,
    );
    const posts = splitThread(words.join(" "), {
      platform: "bluesky",
      numbering: "none",
      position: "end",
    });
    const postWords = posts.flatMap(function splitPost(post) {
      return post.split(/\s+/);
    });
    expect(postWords).toEqual(words);
  });

  it("prefers sentence and paragraph boundaries", function () {
    const paragraphs = `${"Short opening paragraph that stands alone. ".repeat(3).trim()}\n\n${"A second paragraph follows with more words. ".repeat(4).trim()}`;
    const posts = splitThread(paragraphs, { platform: "x", numbering: "none", position: "end" });
    expect(posts[0]).toBe("Short opening paragraph that stands alone. ".repeat(3).trim());
    expect(
      posts.every(function endsSentence(post) {
        return post.endsWith(".");
      }),
    ).toBe(true);
  });

  it("breaks at a line of dashes and keeps short text in one post", function () {
    expect(
      splitThread("One\n---\nTwo", { platform: "x", numbering: "none", position: "end" }),
    ).toEqual(["One", "Two"]);
    expect(splitThread("Hello", { platform: "x", numbering: "slash", position: "end" })).toEqual([
      "Hello 1/1",
    ]);
  });

  it("splits a single word longer than a post", function () {
    const posts = splitThread("a".repeat(700), {
      platform: "x",
      numbering: "none",
      position: "end",
    });
    expect(
      posts.map(function selectLength(post) {
        return post.length;
      }),
    ).toEqual([280, 280, 140]);
  });
});

describe("numbering", function () {
  it("formats and strips every style", function () {
    expect(formatNumbering("thread", 2, 9)).toBe("🧵 2/9");
    expect(stripNumbering("(3/10) Hello there")).toBe("Hello there");
    expect(stripNumbering("Hello there 🧵 3/10")).toBe("Hello there");
    expect(stripNumbering("Ratio 1/2 is fine")).toBe("Ratio 1/2 is fine");
  });
});
