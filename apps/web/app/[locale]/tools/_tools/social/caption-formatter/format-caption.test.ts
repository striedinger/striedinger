import { describe, expect, it } from "vitest";

import {
  defaultCaptionOptions,
  formatCaption,
  toHashtagText,
  type CaptionOptions,
} from "./format-caption";

function format(text: string, options: Partial<CaptionOptions> = {}) {
  return formatCaption(text, { ...defaultCaptionOptions, ...options });
}

describe("formatCaption", function () {
  it("keeps blank lines with an invisible character and trims trailing spaces", function () {
    expect(format("First line   \n\n\nSecond", { hashtagPlacement: "keep" }).caption).toBe(
      "First line\n⠀\n⠀\nSecond",
    );
    expect(format("a\n\nb", { blankLine: "lrm", hashtagPlacement: "keep" }).caption).toBe("a\n‎\nb");
  });

  it("moves hashtags to the end, deduplicated, after a spacer", function () {
    const result = format("Sunset run #running #Sunset\n#running #fitness", { blankLine: "dot" });
    expect(result.caption).toBe("Sunset run\n.\n#running #Sunset #fitness");
    expect(result.removed).toEqual(["#running"]);
  });

  it("puts hashtags in a first comment below a dot separator", function () {
    const result = format("Hello #world", { hashtagPlacement: "comment", separator: "dots" });
    expect(result.caption).toBe("Hello");
    expect(result.firstComment).toBe(".\n.\n.\n.\n.\n#world");
  });

  it("adds camel-cased tags, drops banned ones, and enforces the limit", function () {
    const result = format("Post", {
      extraHashtags: "summer vibes, #beach #sun\nlate night",
      bannedHashtags: "sun",
      hashtagLimit: 2,
    });
    expect(result.hashtags).toEqual(["#SummerVibes", "#beach"]);
    expect(result.removed).toEqual(["#sun", "#LateNight"]);
  });

  it("turns list markers into emoji bullets", function () {
    expect(
      format("- one\n* two\n• three", { bulletEmoji: "✅", hashtagPlacement: "keep" }).caption,
    ).toBe("✅ one\n✅ two\n✅ three");
  });

  it("leaves anchors and emails alone", function () {
    expect(format("Read page#2 or mail a#b@c.com").hashtags).toEqual([]);
  });
});

describe("toHashtagText", function () {
  it("camel-cases phrases and keeps single words as typed", function () {
    expect(toHashtagText("summer vibes 2024")).toBe("SummerVibes2024");
    expect(toHashtagText("iPhone")).toBe("iPhone");
    expect(toHashtagText("café crème")).toBe("CaféCrème");
  });
});
