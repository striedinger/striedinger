import { describe, expect, it } from "vitest";

import type { MockDataRequest } from "./generate-mock-data";

import { generateMockData, generateMockRows, mulberry32 } from "./generate-mock-data";
import { createMockField, createPresetFields } from "./mock-presets";

const request: MockDataRequest = {
  fields: createPresetFields("users", 0),
  format: "json",
  rowCount: 25,
  seed: 42,
  sqlDialect: "postgresql",
  tableName: "users",
};

describe("mulberry32", function () {
  it("repeats the same sequence for the same seed", function () {
    const first = mulberry32(7);
    const second = mulberry32(7);
    const values = Array.from({ length: 5 }, first);
    expect(Array.from({ length: 5 }, second)).toEqual(values);
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...values)).toBeLessThan(1);
    expect(mulberry32(8)()).not.toBe(values[0]);
  });
});

describe("generateMockData", function () {
  it("is reproducible for a seed and different for another", function () {
    expect(generateMockData(request)).toBe(generateMockData(request));
    expect(generateMockData({ ...request, seed: 43 })).not.toBe(generateMockData(request));
  });

  it("keeps names, usernames, and emails of a row consistent", function () {
    const rows = JSON.parse(generateMockData(request)) as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(25);
    for (const row of rows) {
      const handle = `${String(row["first_name"])}.${String(row["last_name"])}`.toLowerCase();
      expect(String(row["email"]).startsWith(handle)).toBe(true);
      expect(row["email"]).toMatch(/@example\.(?:com|org|net)$/);
    }
    expect(
      rows.map(function id(row) {
        return row["id"];
      }),
    ).toEqual(
      Array.from({ length: 25 }, function expectedId(_, index) {
        return index + 1;
      }),
    );
  });

  it("respects numeric ranges, date ranges, enums, and UUID format", function () {
    const fields = [
      { ...createMockField(1, "n", "integer"), minimum: 3, maximum: 5 },
      { ...createMockField(2, "d", "date"), startDate: "2024-02-01", endDate: "2024-02-03" },
      { ...createMockField(3, "e", "enum"), values: "a, b" },
      createMockField(4, "u", "uuid"),
      { ...createMockField(5, "p", "price"), minimum: 1, maximum: 2 },
    ];
    for (const [n, d, e, u, p] of generateMockRows({ fields, rowCount: 200, seed: 1 })) {
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(5);
      expect(["2024-02-01", "2024-02-02", "2024-02-03"]).toContain(d);
      expect(["a", "b"]).toContain(e);
      expect(u).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
      expect(p).toBeGreaterThanOrEqual(1);
      expect(p).toBeLessThanOrEqual(2);
    }
  });

  it("writes CSV, NDJSON, SQL, and TypeScript", function () {
    const small = { ...request, rowCount: 2, fields: createPresetFields("products", 0) };
    expect(generateMockData({ ...small, format: "csv" }).split("\n")[0]).toBe(
      "id,name,brand,color,price,rating,stock,in_stock",
    );
    expect(generateMockData({ ...small, format: "ndjson" }).split("\n")).toHaveLength(2);
    expect(generateMockData({ ...small, format: "sql" })).toContain(
      'CREATE TABLE "users" (\n  "id" INTEGER,',
    );
    const typescript = generateMockData({ ...small, format: "typescript" });
    expect(typescript).toContain("export interface Row {\n  id: number;\n  name: string;");
    expect(typescript).toContain("export const rows: Row[] = [\n  { id: 1000, ");
  });

  it("caps the row count at 10,000", function () {
    expect(
      generateMockRows({
        fields: [createMockField(1, "id", "sequence")],
        rowCount: 50_000,
        seed: 1,
      }),
    ).toHaveLength(10_000);
  });
});
