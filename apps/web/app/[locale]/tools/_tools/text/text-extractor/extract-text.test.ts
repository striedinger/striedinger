import { describe, expect, it } from "vitest";

import { extractFromText, formatExtractedItems, type ExtractionType } from "./extract-text";

function extract(text: string, type: ExtractionType, includeBareDomains = false) {
  return extractFromText(
    text,
    [type],
    { includeBareDomains, sort: false, unique: false },
    "en",
  ).map(function getValue(item) {
    return item.value;
  });
}

describe("extractFromText", function () {
  it("extracts URLs without trailing punctuation but with balanced parentheses", function () {
    expect(
      extract(
        "See https://example.com/a?b=1, (www.test.org) and https://en.wikipedia.org/wiki/Foo_(bar).",
        "url",
      ),
    ).toEqual([
      "https://example.com/a?b=1",
      "www.test.org",
      "https://en.wikipedia.org/wiki/Foo_(bar)",
    ]);
    expect(
      extract("Visit example.co.uk/path or mail me@example.com, version 1.2.3", "url", true),
    ).toEqual(["example.co.uk/path"]);
  });

  it("extracts emails, hashtags with Unicode letters, and mentions", function () {
    expect(extract("Write to José.Ñ@exämple.com or a+b@x.io.", "email")).toEqual([
      "José.Ñ@exämple.com",
      "a+b@x.io",
    ]);
    expect(extract("#café #日本 #123 #a_1 x#no &#39;", "hashtag")).toEqual([
      "#café",
      "#日本",
      "#a_1",
    ]);
    expect(extract("Hi @alice and @bob.smith, not me@mail.com.", "mention")).toEqual([
      "@alice",
      "@bob.smith",
    ]);
  });

  it("extracts numbers with separators, decimals, negatives, and percentages", function () {
    expect(extract("Paid 1,234.56 then -42, 3.5%, 1.234.567 and 7", "number")).toEqual([
      "1,234.56",
      "-42",
      "3.5%",
      "1.234.567",
      "7",
    ]);
  });

  it("extracts international phone numbers but not dates or plain numbers", function () {
    expect(
      extract(
        "Call +1 (555) 123-4567, +44 20 7946 0958 or 030 1234567. Not 2024-01-15 or 12345678.",
        "phone",
      ),
    ).toEqual(["+1 (555) 123-4567", "+44 20 7946 0958", "030 1234567"]);
  });

  it("extracts valid IP addresses and dates", function () {
    expect(
      extract("Hosts 192.168.0.1, 999.1.1.1, ::1 and 2001:db8::8a2e:370:7334 at 12:30:45", "ip"),
    ).toEqual(["192.168.0.1", "::1", "2001:db8::8a2e:370:7334"]);
    expect(extract("On 2024-02-30, 2024-13-01, 03/04/2025 and March 5, 2024.", "date")).toEqual([
      "2024-02-30",
      "03/04/2025",
      "March 5, 2024",
    ]);
  });

  it("groups duplicates with counts and sorts", function () {
    const items = extractFromText(
      "#b #a #B #a",
      ["hashtag"],
      { includeBareDomains: false, sort: true, unique: true },
      "en",
    );
    expect(formatExtractedItems(items, true)).toBe("#a\t2\n#b\t2");
  });
});
