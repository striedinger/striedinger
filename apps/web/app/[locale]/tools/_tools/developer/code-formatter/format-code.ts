import type { SqlLanguage } from "sql-formatter";

import type { XmlErrorKind } from "./xml-format";

import { minifyCss } from "./minify-css";
import { minifyHtml } from "./minify-html";
import { minifyJavaScript } from "./minify-javascript";
import { minifySql } from "./minify-sql";
import { formatXml, minifyXml, XmlFormatError } from "./xml-format";

export const codeLanguages = ["html", "css", "javascript", "json", "xml", "yaml", "sql"] as const;
export type CodeLanguage = (typeof codeLanguages)[number];

export type FormatAction = "beautify" | "minify";
export type IndentStyle = "2" | "4" | "tab";
export type KeywordCase = "lower" | "preserve" | "upper";

export const sqlDialects = [
  "sql",
  "postgresql",
  "mysql",
  "mariadb",
  "sqlite",
  "transactsql",
  "plsql",
  "bigquery",
  "snowflake",
  "redshift",
  "db2",
  "spark",
  "trino",
  "clickhouse",
  "duckdb",
] as const satisfies readonly SqlLanguage[];
export type SqlDialect = (typeof sqlDialects)[number];

export interface FormatCodeRequest {
  readonly action: FormatAction;
  readonly indent: IndentStyle;
  readonly keywordCase: KeywordCase;
  readonly language: CodeLanguage;
  readonly sqlDialect: SqlDialect;
  readonly text: string;
}

export type FormatCodeResult =
  | { readonly status: "ok"; readonly output: string }
  | {
      readonly status: "error";
      readonly column: number | null;
      readonly detail: string;
      readonly line: number | null;
      readonly xmlError: { readonly kind: XmlErrorKind; readonly tagName: string } | null;
    };

function indentUnit(indent: IndentStyle) {
  return indent === "tab" ? "\t" : " ".repeat(Number(indent));
}

function locateOffset(text: string, offset: number) {
  const before = text.slice(0, offset);
  return { line: before.split("\n").length, column: offset - before.lastIndexOf("\n") };
}

function describeJsonError(text: string, error: unknown): FormatCodeResult {
  const message = error instanceof Error ? error.message : String(error);
  const lineColumn = /line (\d+) column (\d+)/u.exec(message);
  if (lineColumn) {
    return {
      status: "error",
      column: Number(lineColumn[2]),
      detail: message,
      line: Number(lineColumn[1]),
      xmlError: null,
    };
  }
  const position = /position (\d+)/u.exec(message);
  if (position) {
    return {
      status: "error",
      ...locateOffset(text, Number(position[1])),
      detail: message,
      xmlError: null,
    };
  }
  return { status: "error", column: null, detail: message, line: null, xmlError: null };
}

async function formatYaml(request: FormatCodeRequest): Promise<FormatCodeResult> {
  const { parseAllDocuments } = await import("yaml");
  const parsed = parseAllDocuments(request.text);
  const documents = Array.isArray(parsed) ? parsed : [];
  for (const document of documents) {
    const [error] = document.errors;
    if (error) {
      const position = error.linePos?.[0];
      return {
        status: "error",
        column: position?.col ?? null,
        detail: error.message.split("\n")[0] ?? error.message,
        line: position?.line ?? null,
        xmlError: null,
      };
    }
  }
  const options =
    request.action === "minify"
      ? ({ collectionStyle: "flow", lineWidth: 0 } as const)
      : { indent: request.indent === "4" ? 4 : 2, lineWidth: 0 };
  return {
    status: "ok",
    output: documents
      .map(function stringifyDocument(document: {
        readonly toString: (settings: Readonly<typeof options>) => string;
      }) {
        return document.toString(options).trimEnd();
      })
      .join("\n---\n"),
  };
}

async function beautifyWithJsBeautify(request: FormatCodeRequest) {
  const { default: beautify } = await import("js-beautify");
  const options = {
    end_with_newline: false,
    indent_size: request.indent === "tab" ? 1 : Number(request.indent),
    indent_with_tabs: request.indent === "tab",
    max_preserve_newlines: 2,
    preserve_newlines: true,
  };
  if (request.language === "html") return beautify.html(request.text, options);
  if (request.language === "css") return beautify.css(request.text, options);
  return beautify.js(request.text, options);
}

async function formatSql(request: FormatCodeRequest) {
  const { format } = await import("sql-formatter");
  return format(request.text, {
    keywordCase: request.keywordCase,
    language: request.sqlDialect,
    tabWidth: request.indent === "4" ? 4 : 2,
    useTabs: request.indent === "tab",
  });
}

function minifyCode(request: FormatCodeRequest) {
  switch (request.language) {
    case "html":
      return minifyHtml(request.text);
    case "css":
      return minifyCss(request.text);
    case "javascript":
      return minifyJavaScript(request.text);
    case "json":
      return JSON.stringify(JSON.parse(request.text));
    case "xml":
      return minifyXml(request.text);
    case "sql":
      return minifySql(request.text);
    case "yaml":
      return "";
    default:
      throw new RangeError("Unexpected language");
  }
}

function beautifyCode(request: FormatCodeRequest) {
  switch (request.language) {
    case "html":
    case "css":
    case "javascript":
      return beautifyWithJsBeautify(request);
    case "json":
      return JSON.stringify(JSON.parse(request.text), null, indentUnit(request.indent));
    case "xml":
      return formatXml(request.text, indentUnit(request.indent));
    case "sql":
      return formatSql(request);
    case "yaml":
      return "";
    default:
      throw new RangeError("Unexpected language");
  }
}

export async function formatCode(request: FormatCodeRequest): Promise<FormatCodeResult> {
  if (request.language === "yaml") return formatYaml(request);
  try {
    const output = request.action === "minify" ? minifyCode(request) : await beautifyCode(request);
    return { status: "ok", output };
  } catch (error) {
    if (request.language === "json") return describeJsonError(request.text, error);
    if (error instanceof XmlFormatError) {
      return {
        status: "error",
        column: error.column,
        detail: "",
        line: error.line,
        xmlError: { kind: error.kind, tagName: error.tagName },
      };
    }
    return {
      status: "error",
      column: null,
      detail: error instanceof Error ? error.message : String(error),
      line: null,
      xmlError: null,
    };
  }
}
