import { describe, expect, it } from "vitest";

import { roundForCsv, toCsv } from "./csv";

describe("toCsv", function () {
  it("quotes cells with separators, quotes, and line breaks", function () {
    expect(
      toCsv([
        ["Year", "Note"],
        [1, 'Say "hi", then\nleave'],
      ]),
    ).toBe('Year,Note\r\n1,"Say ""hi"", then\nleave"');
  });

  it("writes non-finite numbers as empty cells", function () {
    expect(toCsv([[Number.NaN, 2]])).toBe(",2");
  });

  it("rounds money to cents", function () {
    expect(roundForCsv(1234.5678)).toBe(1234.57);
    expect(roundForCsv(Number.POSITIVE_INFINITY)).toBe("");
  });
});
