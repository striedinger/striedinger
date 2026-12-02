import { describe, expect, it } from "vitest";

import { profileTable } from "./profile-table";

const text = [
  "id,city,score,joined,id",
  "1,Paris,10,2024-01-05,a",
  "2,paris,12,2024-03-01,b",
  "3,,11,,c",
  "4,Rome,NA,2023-12-31,d",
  "5,Paris,200,2024-02-10",
  "5,Paris,200,2024-02-10",
].join("\n");

describe("profileTable", function () {
  const profile = profileTable({
    text,
    delimiter: "auto",
    hasHeader: true,
    treatPlaceholdersAsMissing: true,
  });

  it("infers each column's type and counts missing and unique values", function () {
    const [id, city, score, joined] = profile.columns;
    expect(profile.rowCount).toBe(6);
    expect(id).toMatchObject({ kind: "integer", missingCount: 0, uniqueCount: 5 });
    expect(city).toMatchObject({ kind: "string", missingCount: 1, uniqueCount: 3 });
    expect(city?.topValues[0]).toEqual({ value: "Paris", count: 3 });
    expect(score).toMatchObject({ kind: "integer", missingCount: 1 });
    expect(joined?.dateRange).toEqual({
      min: "2023-12-31T00:00:00.000Z",
      max: "2024-03-01T00:00:00.000Z",
    });
  });

  it("describes numeric columns and flags outliers beyond 1.5 × IQR", function () {
    const numeric = profile.columns[2]?.numeric;
    expect(numeric).toMatchObject({ min: 10, max: 200, median: 12, outlierCount: 0 });
    const withOutlier = profileTable({
      text: "v\n1\n2\n3\n4\n5\n100",
      delimiter: ",",
      hasHeader: true,
      treatPlaceholdersAsMissing: false,
    });
    expect(withOutlier.columns[0]?.numeric).toMatchObject({
      outlierCount: 1,
      outlierExamples: [100],
    });
  });

  it("reports duplicate rows, duplicate headers, and ragged rows", function () {
    expect(profile.duplicateRowCount).toBe(1);
    expect(profile.inspection.duplicateHeaders).toEqual(["id"]);
    expect(profile.inspection.raggedRows).toEqual([
      { line: 6, cellCount: 4 },
      { line: 7, cellCount: 4 },
    ]);
  });

  it("counts placeholders as missing only when asked", function () {
    const strict = profileTable({
      text,
      delimiter: "auto",
      hasHeader: true,
      treatPlaceholdersAsMissing: false,
    });
    expect(strict.columns[2]).toMatchObject({ missingCount: 0, kind: "string" });
  });
});
