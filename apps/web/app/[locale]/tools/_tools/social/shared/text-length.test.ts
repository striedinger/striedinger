import { describe, expect, it } from "vitest";

import { measureSms } from "./sms-segments";
import { countGraphemes, findLinks, measureText, twitterLength } from "./text-length";

describe("twitterLength", function () {
  it("counts Latin text one per character", function () {
    expect(twitterLength("Hello, world!")).toBe(13);
    expect(twitterLength("café — naïve")).toBe(12);
  });

  it("weighs CJK characters and emoji as two", function () {
    expect(twitterLength("日本語")).toBe(6);
    expect(twitterLength("hi 👋")).toBe(5);
    expect(twitterLength("👨‍👩‍👧‍👦")).toBe(2);
    expect(twitterLength("🇯🇵")).toBe(2);
  });

  it("counts every link as 23 characters", function () {
    expect(twitterLength("see https://example.com/a/very/long/path?with=query")).toBe(27);
    expect(twitterLength("visit example.com.")).toBe(6 + 23 + 1);
  });

  it("reports where text runs past a limit", function () {
    expect(measureText("abcdef", "twitter", 4)).toEqual({ length: 6, overflowIndex: 4 });
    expect(measureText("ab日", "twitter", 3)).toEqual({ length: 4, overflowIndex: 2 });
  });
});

describe("other counting methods", function () {
  it("counts graphemes for Bluesky and code points elsewhere", function () {
    expect(countGraphemes("👨‍👩‍👧 é")).toBe(3);
    expect(measureText("👨‍👩‍👧", "code-points").length).toBe(5);
  });

  it("counts Mastodon links as 23 characters", function () {
    expect(measureText("link https://joinmastodon.org/apps", "mastodon").length).toBe(28);
  });

  it("finds bare and full links without trailing punctuation", function () {
    expect(
      findLinks("Go to https://a.co/x). Or b.dev!").map(function selectUrl(link) {
        return link.url;
      }),
    ).toEqual(["https://a.co/x", "b.dev"]);
    expect(findLinks("email me@example.com")).toEqual([]);
  });
});

describe("measureSms", function () {
  it("fits 160 GSM characters in one segment and splits longer ones by 153", function () {
    expect(measureSms("a".repeat(160))).toMatchObject({
      encoding: "GSM-7",
      segments: 1,
      remaining: 0,
    });
    expect(measureSms("a".repeat(161))).toMatchObject({
      encoding: "GSM-7",
      segments: 2,
      remaining: 145,
    });
  });

  it("counts extension characters twice", function () {
    expect(measureSms("€[]").units).toBe(6);
  });

  it("falls back to UCS-2 for other characters", function () {
    expect(measureSms("Hi 😀")).toMatchObject({ encoding: "UCS-2", units: 5, segments: 1 });
    expect(measureSms("ж".repeat(71))).toMatchObject({ encoding: "UCS-2", segments: 2 });
  });
});
