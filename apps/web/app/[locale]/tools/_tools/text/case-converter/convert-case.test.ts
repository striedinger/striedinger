import { describe, expect, it } from "vitest";

import { convertCase } from "./convert-case";

describe("convertCase", function () {
  it("splits identifiers and acronyms into code cases", function () {
    expect(convertCase("parseHTTPResponse_v2", "snake")).toBe("parse_http_response_v2");
    expect(convertCase("user account id", "camel")).toBe("userAccountId");
    expect(convertCase("user-account-id", "pascal")).toBe("UserAccountId");
    expect(convertCase("max retry count", "constant")).toBe("MAX_RETRY_COUNT");
  });

  it("keeps minor words lowercase in titles except the first", function () {
    expect(convertCase("the lord of the rings", "title")).toBe("The Lord of the Rings");
  });

  it("capitalizes each sentence", function () {
    expect(convertCase("HELLO THERE. HOW ARE YOU? fine!", "sentence")).toBe(
      "Hello there. How are you? Fine!",
    );
  });

  it("removes accents from slugs and converts every line", function () {
    expect(convertCase("Crème Brûlée Recipe!\nSecond Line", "slug")).toBe(
      "creme-brulee-recipe\nsecond-line",
    );
  });
});
