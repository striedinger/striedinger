import { parseAllDocuments, stringify } from "yaml";

import type { ReadonlyValue } from "../../../../../../lib/values";
import type { JsonValue } from "../../../../json/types";
import type {
  ConvertError,
  ConvertRequest,
  ConvertResponse,
  DetectedFormat,
} from "./convert-formats";

import { parseJsonValue } from "../../../../json/json-value";
import { isJsonArray } from "../../../../json/types";
import { parseDelimitedText, writeDelimitedText } from "../shared/delimited-text";
import { flattenJson } from "../shared/flatten-json";
import { inferCellValue } from "../shared/infer-cell-value";
import { getOwnProperty } from "../shared/own-property";
import { parseJsonDocument } from "../shared/parse-json-document";
import { writeSql } from "../shared/write-sql";
import { jsonToXml, XmlSyntaxError, xmlToJson } from "./xml";

interface Table {
  readonly columns: string[];
  readonly rows: JsonValue[][];
}

type DataModel =
  | { readonly kind: "table"; readonly table: Table }
  | { readonly kind: "tree"; readonly value: JsonValue };

class ConvertFailure extends Error {
  readonly detail: ConvertError;

  constructor(detail: ConvertError) {
    super(detail.kind);
    this.name = "ConvertFailure";
    this.detail = detail;
  }
}

function detectFormat(text: string): DetectedFormat {
  const trimmed = text.trimStart();
  if (trimmed.startsWith("<")) return "xml";
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    if (parseJsonDocument(trimmed).status === "valid") return "json";
    const lines = trimmed.split(/\r?\n/u).filter(function hasContent(line) {
      return line.trim() !== "";
    });
    if (
      lines.length > 1 &&
      lines.every(function isJsonLine(line) {
        return parseJsonDocument(line).status === "valid";
      })
    ) {
      return "ndjson";
    }
    return "json";
  }
  const firstLine = trimmed.split(/\r?\n/u, 1)[0] ?? "";
  const tabs = firstLine.split("\t").length - 1;
  const commas = firstLine.split(",").length - 1;
  if (tabs > 0 && tabs >= commas) return "tsv";
  if (/^(?:---|%YAML)/u.test(firstLine) || firstLine.startsWith("- ")) return "yaml";
  if (/^[^,;\t|"]+:(?:\s|$)/u.test(firstLine) && commas === 0) return "yaml";
  return "csv";
}

function readInput(request: ConvertRequest, format: DetectedFormat): DataModel {
  const { input } = request;
  switch (format) {
    case "csv":
    case "tsv": {
      const parsed = parseDelimitedText(input, format === "tsv" ? "\t" : request.inputDelimiter);
      const width = parsed.rows.reduce(function widest(max, row: readonly string[]) {
        return Math.max(max, row.length);
      }, 0);
      const [firstRow = []] = parsed.rows;
      const columns = Array.from({ length: width }, function nameColumn(_, index) {
        const header = request.hasHeader ? firstRow[index]?.trim() : undefined;
        return header === undefined || header === "" ? `column${index + 1}` : header;
      });
      const rows = (request.hasHeader ? parsed.rows.slice(1) : parsed.rows).map(function readRow(
        row: readonly string[],
      ) {
        return columns.map(function readCell(_, index) {
          const cell = row[index] ?? "";
          return request.inferTypes ? inferCellValue(cell) : cell;
        });
      });
      return { kind: "table", table: { columns, rows } };
    }
    case "json": {
      const document = parseJsonDocument(input);
      if (document.status === "invalid")
        throw new ConvertFailure({ kind: "json", error: document.error });
      return { kind: "tree", value: document.status === "valid" ? document.value : null };
    }
    case "ndjson": {
      const values: JsonValue[] = [];
      for (const [index, line] of input.split(/\r?\n/u).entries()) {
        if (!line.trim()) continue;
        try {
          values.push(parseJsonValue(line));
        } catch {
          throw new ConvertFailure({ kind: "ndjson", line: index + 1 });
        }
      }
      return { kind: "tree", value: values };
    }
    case "yaml": {
      const documents = parseAllDocuments(input);
      const list = Array.isArray(documents) ? documents : [];
      for (const document of list) {
        const [error] = document.errors;
        if (error) {
          const position = error.linePos?.[0];
          throw new ConvertFailure({
            kind: "yaml",
            line: position?.line ?? 1,
            column: position?.col ?? 1,
          });
        }
      }
      const values = list.map(function toJson(document: { readonly toJS: () => unknown }) {
        return toJsonValue(document.toJS());
      });
      return { kind: "tree", value: values.length === 1 ? (values[0] ?? null) : values };
    }
    case "xml":
      try {
        return { kind: "tree", value: xmlToJson(input, request.inferTypes) };
      } catch (error) {
        if (error instanceof XmlSyntaxError)
          throw new ConvertFailure({ kind: "xml", line: error.line });
        throw error;
      }
    default:
      throw new RangeError("Unexpected format");
  }
}

function toJsonValue(value: unknown): JsonValue {
  const serialized: unknown = JSON.stringify(
    value,
    function replaceSpecial(_: string, item: unknown): unknown {
      if (item instanceof Map) return Object.fromEntries(item);
      if (item instanceof Set) return [...item];
      if (typeof item === "bigint") return Number(item);
      return item;
    },
  );
  return typeof serialized === "string" ? parseJsonValue(serialized) : null;
}

function findRecords(value: JsonValue): readonly JsonValue[] {
  let current = value;
  for (let depth = 0; depth < 8; depth += 1) {
    if (isJsonArray(current)) return current;
    if (current === null || typeof current !== "object") return [current];
    const entries = Object.entries(current);
    const [onlyEntry] = entries;
    if (entries.length !== 1 || !onlyEntry) return [current];
    const [, inner] = onlyEntry;
    if (inner === null || typeof inner !== "object") return [current];
    current = inner;
  }
  return [current];
}

function treeToTable(value: JsonValue, flatten: boolean): Table {
  const columns: string[] = [];
  const columnIndexes = new Map<string, number>();
  const records = findRecords(value).map(function toRecord(record): Record<string, JsonValue> {
    if (record === null || typeof record !== "object" || isJsonArray(record)) {
      if (isJsonArray(record) && flatten) return flattenJson(record, "dot", ".");
      return { value: record };
    }
    return flatten ? flattenJson(record, "dot", ".") : record;
  });
  for (const record of records) {
    for (const key of Object.keys(record)) {
      if (!columnIndexes.has(key)) {
        columnIndexes.set(key, columns.length);
        columns.push(key === "" ? "value" : key);
      }
    }
  }
  const keys = [...columnIndexes.keys()];
  const rows = records.map(function toRow<RecordType extends Record<string, JsonValue>>(
    record: Readonly<RecordType>,
  ) {
    return keys.map(function readCell(key) {
      const cell = getOwnProperty(record, key);
      if (cell === undefined) return null;
      return cell !== null && typeof cell === "object" ? JSON.stringify(cell) : cell;
    });
  });
  return { columns, rows };
}

function tableToObjects<TableType extends Table>(table: Readonly<TableType>): JsonValue[] {
  return table.rows.map(function toObject(row: readonly JsonValue[]) {
    return Object.fromEntries(
      table.columns.map(function toEntry(column, index) {
        return [column, row[index] ?? null];
      }),
    );
  });
}

function cellText(cell: JsonValue) {
  if (cell === null) return "";
  return typeof cell === "string" ? cell : JSON.stringify(cell);
}

function escapeHtml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeMarkdownCell(text: string) {
  return text.replaceAll("\\", "\\\\").replaceAll("|", "\\|").replaceAll(/\r?\n/gu, "<br>");
}

function writeMarkdownTable<TableType extends Table>(table: Readonly<TableType>) {
  const header = `| ${table.columns.map(escapeMarkdownCell).join(" | ")} |`;
  const divider = `| ${table.columns
    .map(function alignColumn(_, index) {
      const isNumeric =
        table.rows.length > 0 &&
        table.rows.every(function isNumber(row: readonly JsonValue[]) {
          const cell = row[index];
          return typeof cell === "number" || cell === null;
        });
      return isNumeric ? "---:" : "---";
    })
    .join(" | ")} |`;
  const body = table.rows.map(function writeRow(row: readonly JsonValue[]) {
    return `| ${table.columns
      .map(function writeCell(_, index) {
        return escapeMarkdownCell(cellText(row[index] ?? null));
      })
      .join(" | ")} |`;
  });
  return [header, divider, ...body].join("\n");
}

function writeHtmlTable<TableType extends Table>(table: Readonly<TableType>) {
  const headerCells = table.columns.map(function writeHeader(column) {
    return `      <th>${escapeHtml(column)}</th>`;
  });
  const bodyRows = table.rows.map(function writeRow(row: readonly JsonValue[]) {
    const cells = table.columns.map(function writeCell(_, index) {
      return `      <td>${escapeHtml(cellText(row[index] ?? null))}</td>`;
    });
    return `    <tr>\n${cells.join("\n")}\n    </tr>`;
  });
  return [
    "<table>",
    "  <thead>",
    "    <tr>",
    ...headerCells,
    "    </tr>",
    "  </thead>",
    "  <tbody>",
    ...bodyRows,
    "  </tbody>",
    "</table>",
  ].join("\n");
}

function writeOutput<ModelType extends DataModel>(
  model: ReadonlyValue<ModelType>,
  request: ConvertRequest,
): string {
  const { outputFormat } = request;
  function getTable() {
    return model.kind === "table" ? model.table : treeToTable(model.value, request.flattenNested);
  }
  function getTree(): JsonValue {
    if (model.kind === "tree") return model.value;
    if (request.jsonShape === "arrays") {
      return request.writeHeader ? [model.table.columns, ...model.table.rows] : model.table.rows;
    }
    return tableToObjects(model.table);
  }
  switch (outputFormat) {
    case "json":
      return JSON.stringify(getTree(), null, request.prettyJson ? 2 : undefined);
    case "ndjson": {
      const tree = getTree();
      return (isJsonArray(tree) ? tree : [tree])
        .map(function writeLine(item) {
          return JSON.stringify(item);
        })
        .join("\n");
    }
    case "yaml":
      return stringify(getTree(), { lineWidth: 0 });
    case "xml":
      return jsonToXml(
        model.kind === "tree" ? model.value : { rows: { row: tableToObjects(model.table) } },
      );
    case "markdown":
      return writeMarkdownTable(getTable());
    case "html":
      return writeHtmlTable(getTable());
    case "sql":
      return writeSql(getTable(), {
        dialect: request.sqlDialect,
        tableName: request.tableName,
        includeCreateTable: request.includeCreateTable,
        batchSize: request.batchSize,
      });
    case "csv":
    case "tsv":
    case "delimited": {
      const table = getTable();
      const rows = table.rows.map(function writeRow(row: readonly JsonValue[]) {
        return row.map(function mapCellText(entryValue) {
          return cellText(entryValue);
        });
      });
      const delimiter =
        outputFormat === "csv"
          ? ","
          : outputFormat === "tsv"
            ? "\t"
            : request.outputDelimiter || ",";
      return writeDelimitedText(request.writeHeader ? [table.columns, ...rows] : rows, {
        delimiter,
        lineEnding: request.lineEnding,
        quoteStyle: request.quoteStyle,
      });
    }
    default:
      throw new RangeError("Unexpected outputFormat");
  }
}

export function convertData(request: ConvertRequest): ConvertResponse {
  if (!request.input.trim()) return { status: "empty" };
  const detectedFormat =
    request.inputFormat === "auto" ? detectFormat(request.input) : request.inputFormat;
  let model: DataModel;
  try {
    model = readInput(request, detectedFormat);
  } catch (error) {
    if (error instanceof ConvertFailure)
      return { status: "invalid", detectedFormat, error: error.detail };
    throw error;
  }
  const table =
    model.kind === "table" ? model.table : treeToTable(model.value, request.flattenNested);
  return {
    status: "valid",
    detectedFormat,
    output: writeOutput(model, request),
    rowCount: table.rows.length,
    columnCount: table.columns.length,
  };
}
