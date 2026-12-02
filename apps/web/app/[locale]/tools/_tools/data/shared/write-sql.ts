import type { JsonValue } from "../../../../json/types";

import { parseIsoDate } from "./infer-cell-value";

export const sqlDialects = ["postgresql", "mysql", "sqlite", "sqlserver"] as const;

export type SqlDialect = (typeof sqlDialects)[number];

export interface SqlTable {
  columns: readonly string[];
  rows: ReadonlyArray<readonly JsonValue[]>;
}

export interface SqlWriteOptions {
  batchSize: number;
  dialect: SqlDialect;
  includeCreateTable: boolean;
  tableName: string;
}

/** Quotes an identifier the way the dialect expects, escaping embedded quotes. */
function quoteSqlIdentifier(name: string, dialect: SqlDialect) {
  if (dialect === "mysql") return `\`${name.replaceAll("`", "``")}\``;
  if (dialect === "sqlserver") return `[${name.replaceAll("]", "]]")}]`;
  return `"${name.replaceAll('"', '""')}"`;
}

/** Writes a value as a SQL literal for the dialect. */
function toSqlLiteral(value: JsonValue, dialect: SqlDialect): string {
  if (value === null) return "NULL";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
  if (typeof value === "boolean") {
    if (dialect === "sqlite" || dialect === "sqlserver") return value ? "1" : "0";
    return value ? "TRUE" : "FALSE";
  }
  const text = typeof value === "string" ? value : JSON.stringify(value);
  const escaped = text.replaceAll("'", "''");
  if (dialect === "mysql") return `'${escaped.replaceAll("\\", "\\\\")}'`;
  if (dialect === "sqlserver" && hasNonAscii(text)) return `N'${escaped}'`;
  return `'${escaped}'`;
}

function hasNonAscii(text: string) {
  for (let index = 0; index < text.length; index += 1) {
    if ((text.codePointAt(index) ?? 0) > 127) return true;
  }
  return false;
}

type ColumnKind = "boolean" | "date" | "datetime" | "float" | "integer" | "json" | "text";

function inferColumnKind(values: Iterable<JsonValue>): { kind: ColumnKind; maxLength: number } {
  const kinds = new Set<ColumnKind>();
  let maxLength = 0;
  let largestInteger = 0;
  for (const value of values) {
    if (value === null) continue;
    if (typeof value === "boolean") kinds.add("boolean");
    else if (typeof value === "number") {
      if (Number.isInteger(value)) {
        kinds.add("integer");
        largestInteger = Math.max(largestInteger, Math.abs(value));
      } else {
        kinds.add("float");
      }
    } else if (typeof value === "string") {
      maxLength = Math.max(maxLength, value.length);
      if (Number.isNaN(parseIsoDate(value))) kinds.add("text");
      else kinds.add(value.length > 10 ? "datetime" : "date");
    } else {
      kinds.add("json");
    }
  }
  if (kinds.size === 0) return { kind: "text", maxLength };
  if (kinds.size === 1) {
    const [kind = "text"] = kinds;
    return {
      kind: kind === "integer" && largestInteger > 2_147_483_647 ? "float" : kind,
      maxLength,
    };
  }
  if (
    [...kinds].every(function isNumeric(kind) {
      return kind === "integer" || kind === "float";
    })
  ) {
    return { kind: "float", maxLength };
  }
  if (
    [...kinds].every(function isTemporal(kind) {
      return kind === "date" || kind === "datetime";
    })
  ) {
    return { kind: "datetime", maxLength };
  }
  return { kind: kinds.has("json") ? "json" : "text", maxLength };
}

function toSqlType(
  { kind, maxLength }: { kind: ColumnKind; maxLength: number },
  dialect: SqlDialect,
) {
  switch (kind) {
    case "integer":
      return dialect === "sqlserver" ? "INT" : "INTEGER";
    case "float":
      if (dialect === "postgresql") return "DOUBLE PRECISION";
      if (dialect === "mysql") return "DOUBLE";
      return dialect === "sqlite" ? "REAL" : "FLOAT";
    case "boolean":
      if (dialect === "sqlite") return "INTEGER";
      return dialect === "sqlserver" ? "BIT" : "BOOLEAN";
    case "date":
      return dialect === "sqlite" ? "TEXT" : "DATE";
    case "datetime":
      if (dialect === "postgresql") return "TIMESTAMP";
      if (dialect === "sqlserver") return "DATETIME2";
      return dialect === "sqlite" ? "TEXT" : "DATETIME";
    case "json":
      if (dialect === "postgresql") return "JSONB";
      if (dialect === "mysql") return "JSON";
      return dialect === "sqlserver" ? "NVARCHAR(MAX)" : "TEXT";
    case "text":
      if (dialect === "mysql")
        return maxLength <= 255 ? `VARCHAR(${Math.max(1, maxLength)})` : "TEXT";
      if (dialect === "sqlserver") {
        return maxLength <= 4000 ? `NVARCHAR(${Math.max(1, maxLength)})` : "NVARCHAR(MAX)";
      }
      return "TEXT";
  }
}

/** Writes a CREATE TABLE statement with inferred column types and batched INSERT statements. */
export function writeSql(table: SqlTable, options: SqlWriteOptions) {
  const { dialect } = options;
  const tableName = quoteSqlIdentifier(options.tableName.trim() || "data", dialect);
  const columns = table.columns.map(function quoteColumn(column) {
    return quoteSqlIdentifier(column, dialect);
  });
  const statements: string[] = [];
  if (options.includeCreateTable) {
    const definitions = table.columns.map(function defineColumn(_, columnIndex) {
      const type = toSqlType(
        inferColumnKind(
          table.rows.map(function selectCell(row) {
            return row[columnIndex] ?? null;
          }),
        ),
        dialect,
      );
      return `  ${columns[columnIndex] ?? ""} ${type}`;
    });
    statements.push(`CREATE TABLE ${tableName} (\n${definitions.join(",\n")}\n);`);
  }
  const limit = dialect === "sqlserver" ? 1_000 : 10_000;
  const batchSize = Math.min(limit, Math.max(1, Math.floor(options.batchSize) || 1));
  for (let start = 0; start < table.rows.length; start += batchSize) {
    const values = table.rows.slice(start, start + batchSize).map(function writeRow(row) {
      const literals = table.columns.map(function writeCell(_, columnIndex) {
        return toSqlLiteral(row[columnIndex] ?? null, dialect);
      });
      return `  (${literals.join(", ")})`;
    });
    statements.push(
      `INSERT INTO ${tableName} (${columns.join(", ")}) VALUES\n${values.join(",\n")};`,
    );
  }
  return statements.join("\n\n");
}
