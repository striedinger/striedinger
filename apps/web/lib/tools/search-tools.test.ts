import { describe, expect, it } from "vitest";

import { searchTools } from "./search-tools";
import { toolCatalog } from "./tool-catalog";

function searchSlugs(query: string, directory: Readonly<Record<string, string>> = {}) {
  return searchTools(toolCatalog, query, directory).map(function selectSlug(entry) {
    return entry.slug;
  });
}

describe("searchTools", function () {
  it("finds merged tools by the names of the tools they replace", function () {
    expect(searchSlugs("jpg to png")).toContain("image");
    expect(searchSlugs("snake case")[0]).toBe("case-converter");
    expect(searchSlugs("pomodoro")).toEqual(["timers"]);
  });

  it("ranks name matches first and matches translated names without accents", function () {
    const directory = { "Case Converter": "Convertidor de mayúsculas" };
    expect(searchSlugs("mayusculas", directory)[0]).toBe("case-converter");
  });

  it("requires every word of the query to match", function () {
    expect(searchSlugs("pdf zzzz")).toEqual([]);
    expect(searchSlugs("   ")).toEqual([]);
  });
});
