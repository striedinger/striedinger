import { describe, expect, it } from "vitest";

import type { ConvertOptions, ConvertRequest } from "./convert-formats";

import { convertData, detectFormat } from "./convert-data";

const defaults: ConvertOptions = {
  batchSize: 100,
  flattenNested: true,
  hasHeader: true,
  includeCreateTable: true,
  inferTypes: true,
  inputDelimiter: "auto",
  inputFormat: "auto",
  jsonShape: "objects",
  lineEnding: "\n",
  outputDelimiter: ";",
  outputFormat: "json",
  prettyJson: false,
  quoteStyle: "minimal",
  sqlDialect: "postgresql",
  tableName: "people",
  writeHeader: true,
};

function convert(input: string, options: Partial<ConvertRequest> = {}) {
  const result = convertData({ ...defaults, input, ...options });
  if (result.status !== "valid")
    throw new Error(`Expected valid output, got ${JSON.stringify(result)}`);
  return result.output;
}

const csv = 'name,age,active\nAda,36,true\n"Lovelace, A",,false';

describe("convertData", function () {
  it("detects formats from pasted text", function () {
    expect(detectFormat(csv)).toBe("csv");
    expect(detectFormat("a\tb\n1\t2")).toBe("tsv");
    expect(detectFormat('[{"a":1}]')).toBe("json");
    expect(detectFormat('{"a":1}\n{"a":2}')).toBe("ndjson");
    expect(detectFormat("name: Ada\nage: 36")).toBe("yaml");
    expect(detectFormat("<rows><row/></rows>")).toBe("xml");
  });

  it("converts CSV to typed JSON objects or arrays", function () {
    expect(JSON.parse(convert(csv))).toEqual([
      { name: "Ada", age: 36, active: true },
      { name: "Lovelace, A", age: null, active: false },
    ]);
    expect(JSON.parse(convert(csv, { inferTypes: false, jsonShape: "arrays" }))).toEqual([
      ["name", "age", "active"],
      ["Ada", "36", "true"],
      ["Lovelace, A", "", "false"],
    ]);
  });

  it("round-trips CSV through JSON, TSV, YAML, NDJSON, and XML", function () {
    for (const outputFormat of ["json", "tsv", "yaml", "ndjson", "xml"] as const) {
      const intermediate = convert(csv, { outputFormat });
      expect(convert(intermediate, { outputFormat: "csv" })).toBe(
        'name,age,active\nAda,36,true\n"Lovelace, A",,false',
      );
    }
  });

  it("changes delimiters, quoting, and line endings", function () {
    expect(convert("a;b\n1;x y", { outputFormat: "delimited", outputDelimiter: "|" })).toBe(
      "a|b\n1|x y",
    );
    expect(
      convert("a,b\n1,2", { outputFormat: "csv", quoteStyle: "all", lineEnding: "\r\n" }),
    ).toBe('"a","b"\r\n"1","2"');
    expect(convert("1,2\n3,4", { outputFormat: "csv", hasHeader: false, writeHeader: false })).toBe(
      "1,2\n3,4",
    );
  });

  it("flattens nested JSON for tables", function () {
    expect(
      convert('{"data":[{"id":1,"user":{"name":"A"},"tags":["x"]}]}', { outputFormat: "csv" }),
    ).toBe("id,user.name,tags.0\n1,A,x");
    expect(
      convert('[{"id":1,"user":{"name":"A"}}]', { outputFormat: "csv", flattenNested: false }),
    ).toBe('id,user\n1,"{""name"":""A""}"');
  });

  it("writes JSON to YAML without flattening", function () {
    expect(convert('{"a":{"b":[1,2]}}', { outputFormat: "yaml" })).toBe(
      "a:\n  b:\n    - 1\n    - 2\n",
    );
  });

  it("writes Markdown and HTML tables", function () {
    expect(convert("a,b\n1,x|y", { outputFormat: "markdown" })).toBe(
      "| a | b |\n| ---: | --- |\n| 1 | x\\|y |",
    );
    expect(convert("a\n<b>", { outputFormat: "html" })).toContain("<td>&lt;b&gt;</td>");
  });

  it("writes CREATE TABLE and batched INSERT statements per dialect", function () {
    expect(convert(csv, { outputFormat: "sql", batchSize: 1 })).toBe(`CREATE TABLE "people" (
  "name" TEXT,
  "age" INTEGER,
  "active" BOOLEAN
);

INSERT INTO "people" ("name", "age", "active") VALUES
  ('Ada', 36, TRUE);

INSERT INTO "people" ("name", "age", "active") VALUES
  ('Lovelace, A', NULL, FALSE);`);
    expect(
      convert("it's,n\nO'Brien,1.5", {
        outputFormat: "sql",
        sqlDialect: "mysql",
        includeCreateTable: false,
      }),
    ).toBe("INSERT INTO `people` (`it's`, `n`) VALUES\n  ('O''Brien', 1.5);");
    expect(convert("a\ntrue", { outputFormat: "sql", sqlDialect: "sqlserver" })).toContain(
      "[a] BIT",
    );
  });

  it("reads XML attributes, repeated elements, and entities", function () {
    expect(
      JSON.parse(
        convert(
          '<?xml version="1.0"?><list><item id="1">A &amp; B</item><item id="2"><![CDATA[<x>]]></item></list>',
        ),
      ),
    ).toEqual({
      list: {
        item: [
          { "@id": 1, "#text": "A & B" },
          { "@id": 2, "#text": "<x>" },
        ],
      },
    });
  });

  it("keeps XML names and entities that match built-in object properties as data", function () {
    expect(
      JSON.parse(
        convert(
          "<root><constructor>a</constructor><__proto__>b</__proto__><x>&constructor; &#99999999;</x></root>",
        ),
      ),
    ).toEqual({ root: { constructor: "a", ["__proto__"]: "b", x: "&constructor; &#99999999;" } });
  });

  it("leaves cells empty when a record lacks a column named like a built-in property", function () {
    expect(
      convert('[{"constructor":1},{"name":"A"}]', { outputFormat: "csv", flattenNested: false }),
    ).toBe("constructor,name\n1,\n,A");
  });

  it("reports where JSON, YAML, and XML input is invalid", function () {
    expect(convertData({ ...defaults, input: '[{"a":1},]', inputFormat: "json" })).toMatchObject({
      status: "invalid",
      error: { kind: "json", error: { line: 1, column: 10 } },
    });
    expect(
      convertData({ ...defaults, input: "a: [1, 2\nb: 3", inputFormat: "yaml" }),
    ).toMatchObject({
      status: "invalid",
      error: { kind: "yaml" },
    });
    expect(convertData({ ...defaults, input: "<a>\n<b></a>", inputFormat: "xml" })).toMatchObject({
      status: "invalid",
      error: { kind: "xml", line: 2 },
    });
  });
});
