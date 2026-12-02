import { describe, expect, it } from "vitest";

import { toCsv } from "./to-csv";

describe("toCsv", function () {
  it("quotes cells with separators and escapes quotes", function () {
    expect(
      toCsv([
        ["Path", "Size"],
        ['a "b", c.txt', 12],
      ]),
    ).toBe('Path,Size\r\n"a ""b"", c.txt",12');
  });

  it("keeps spreadsheets from running file names as formulas", function () {
    expect(toCsv([["=HYPERLINK(1)", "-x"]])).toBe("'=HYPERLINK(1),'-x");
  });
});
