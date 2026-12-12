import type { JsonValue } from "../../../../json/types";
import type { SqlDialect } from "../shared/write-sql";

import { itemAt } from "../../../../../../lib/values";
import { writeDelimitedText } from "../shared/delimited-text";
import { writeSql } from "../shared/write-sql";
import {
  colorNames,
  companyPrefixes,
  companySuffixes,
  domainNames,
  firstNames,
  jobAreas,
  jobLevels,
  jobRoles,
  lastNames,
  loremWords,
  places,
  productAdjectives,
  productMaterials,
  productNouns,
  streetNames,
  streetSuffixes,
  websiteWords,
} from "./word-lists";

export const mockFieldTypes = [
  "sequence",
  "uuid",
  "firstName",
  "lastName",
  "fullName",
  "username",
  "email",
  "phone",
  "address",
  "city",
  "country",
  "company",
  "jobTitle",
  "integer",
  "float",
  "price",
  "boolean",
  "date",
  "timestamp",
  "product",
  "color",
  "url",
  "ipv4",
  "sentence",
  "paragraph",
  "enum",
] as const;

export type MockFieldType = (typeof mockFieldTypes)[number];

export interface MockField {
  readonly endDate: string;
  readonly id: number;
  readonly maximum: number;
  readonly minimum: number;
  readonly name: string;
  readonly startDate: string;
  readonly type: MockFieldType;
  readonly values: string;
}

export const mockOutputFormats = ["json", "ndjson", "csv", "sql", "typescript"] as const;

export type MockOutputFormat = (typeof mockOutputFormats)[number];

export interface MockDataRequest {
  readonly fields: readonly MockField[];
  readonly format: MockOutputFormat;
  readonly rowCount: number;
  readonly seed: number;
  readonly sqlDialect: SqlDialect;
  readonly tableName: string;
}

export const maximumMockRows = 10_000;

function mulberry32(seed: number) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d_2b_79_f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function createPicker(random: () => number) {
  function integer(minimum: number, maximum: number) {
    const low = Math.ceil(Math.min(minimum, maximum));
    const high = Math.floor(Math.max(minimum, maximum));
    return low + Math.floor(random() * (high - low + 1));
  }
  function pick<Item>(items: readonly Item[]): Item {
    return itemAt(items, integer(0, items.length - 1));
  }
  return { integer, pick };
}

const dayMilliseconds = 86_400_000;

function parseDay(text: string, fallback: number) {
  const time = Date.parse(`${text}T00:00:00Z`);
  return Number.isNaN(time) ? fallback : time;
}

function generateMockRows(request: Pick<MockDataRequest, "fields" | "rowCount" | "seed">) {
  const random = mulberry32(request.seed);
  const { integer, pick } = createPicker(random);
  const rowCount = Math.min(maximumMockRows, Math.max(0, Math.floor(request.rowCount)));

  function uuid() {
    const hex = Array.from({ length: 32 }, function randomHex() {
      return integer(0, 15).toString(16);
    });
    hex[12] = "4";
    hex[16] = (8 + integer(0, 3)).toString(16);
    const text = hex.join("");
    return `${text.slice(0, 8)}-${text.slice(8, 12)}-${text.slice(12, 16)}-${text.slice(16, 20)}-${text.slice(20)}`;
  }

  function words(count: number) {
    return Array.from({ length: count }, function pickWord() {
      return pick(loremWords);
    });
  }

  function sentence() {
    const text = words(integer(6, 12)).join(" ");
    return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
  }

  return Array.from({ length: rowCount }, function generateRow(_, rowIndex): JsonValue[] {
    const first = pick(firstNames);
    const last = pick(lastNames);
    const place = pick(places);
    const handle = `${first}.${last}`.toLowerCase();
    function generateValue(field: MockField): JsonValue {
      const { minimum, maximum } = field;
      switch (field.type) {
        case "sequence":
          return (Number.isFinite(minimum) ? minimum : 1) + rowIndex;
        case "uuid":
          return uuid();
        case "firstName":
          return first;
        case "lastName":
          return last;
        case "fullName":
          return `${first} ${last}`;
        case "username":
          return `${handle.replace(".", pick(["", "_", "."]))}${integer(1, 99)}`;
        case "email":
          return `${handle}${rowIndex}@${pick(domainNames)}`;
        case "phone":
          return `+1 555-01${String(integer(0, 99)).padStart(2, "0")}-${String(integer(0, 9999)).padStart(4, "0")}`;
        case "address":
          return `${integer(1, 9999)} ${pick(streetNames)} ${pick(streetSuffixes)}`;
        case "city":
          return place[0];
        case "country":
          return place[1];
        case "company":
          return `${pick(companyPrefixes)} ${pick(companySuffixes)}`;
        case "jobTitle":
          return `${pick(jobLevels)} ${pick(jobAreas)} ${pick(jobRoles)}`;
        case "integer":
          return integer(minimum, maximum);
        case "float":
          return Math.round((minimum + random() * (maximum - minimum)) * 1_000) / 1_000;
        case "price":
          return Math.round((minimum + random() * (maximum - minimum)) * 100) / 100;
        case "boolean":
          return random() < 0.5;
        case "date":
        case "timestamp": {
          const start = parseDay(field.startDate, Date.UTC(2020, 0, 1));
          const end = parseDay(field.endDate, Date.UTC(2025, 11, 31));
          const low = Math.min(start, end);
          const time = low + Math.floor(random() * (Math.abs(end - start) + dayMilliseconds));
          const iso = new Date(Math.floor(time / 1_000) * 1_000).toISOString();
          return field.type === "date" ? iso.slice(0, 10) : iso.replace(".000", "");
        }
        case "product":
          return `${pick(productAdjectives)} ${pick(productMaterials)} ${pick(productNouns)}`;
        case "color":
          return pick(colorNames);
        case "url":
          return `https://www.${pick(websiteWords)}.example/${pick(loremWords)}/${integer(1, 999)}`;
        case "ipv4":
          return `${integer(1, 223)}.${integer(0, 255)}.${integer(0, 255)}.${integer(1, 254)}`;
        case "sentence":
          return sentence();
        case "paragraph":
          return Array.from({ length: integer(3, 5) }, sentence).join(" ");
        case "enum": {
          const choices = field.values
            .split(",")
            .map(function trimChoice(choice) {
              return choice.trim();
            })
            .filter(Boolean);
          return choices.length > 0 ? pick(choices) : null;
        }
        default:
          throw new RangeError("Unexpected type");
      }
    }
    return request.fields.map(generateValue);
  });
}

function getColumnNames(fields: readonly MockField[]) {
  const used = new Map<string, number>();
  return fields.map(function nameColumn(field, index) {
    const base = field.name.trim() || `field_${index + 1}`;
    const seen = used.get(base) ?? 0;
    used.set(base, seen + 1);
    return seen === 0 ? base : `${base}_${seen + 1}`;
  });
}

function formatTypeScriptKey(key: string) {
  return /^[A-Za-z_$][\w$]*$/u.test(key) ? key : JSON.stringify(key);
}

function getTypeScriptType(type: MockFieldType) {
  if (type === "boolean") return "boolean";
  if (type === "integer" || type === "float" || type === "price" || type === "sequence")
    return "number";
  return "string";
}

export function generateMockData(request: MockDataRequest): string {
  const rows = generateMockRows(request);
  const columns = getColumnNames(request.fields);
  function toObject(row: readonly JsonValue[]) {
    return Object.fromEntries(
      columns.map(function toEntry(column, index) {
        return [column, row[index] ?? null];
      }),
    );
  }
  switch (request.format) {
    case "json":
      return JSON.stringify(
        rows.map(function mapToObject(entryValue: readonly JsonValue[]) {
          return toObject(entryValue);
        }),
        null,
        2,
      );
    case "ndjson":
      return rows
        .map(function writeLine(row: readonly JsonValue[]) {
          return JSON.stringify(toObject(row));
        })
        .join("\n");
    case "csv":
      return writeDelimitedText(
        [
          columns,
          ...rows.map(function writeRow(row: readonly JsonValue[]) {
            return row.map(function writeCell(cell) {
              if (cell === null) return "";
              return typeof cell === "string" ? cell : JSON.stringify(cell);
            });
          }),
        ],
        { delimiter: ",", lineEnding: "\n", quoteStyle: "minimal" },
      );
    case "sql":
      return writeSql(
        { columns, rows },
        {
          dialect: request.sqlDialect,
          tableName: request.tableName,
          includeCreateTable: true,
          batchSize: 500,
        },
      );
    case "typescript": {
      const members = request.fields.map(function writeMember(field, index) {
        const type = field.type === "enum" ? "string | null" : getTypeScriptType(field.type);
        return `  ${formatTypeScriptKey(columns[index] ?? "")}: ${type};`;
      });
      const items = rows.map(function writeItem(row: readonly JsonValue[]) {
        const entries = columns.map(function writeEntry(column, index) {
          return `${formatTypeScriptKey(column)}: ${JSON.stringify(row[index] ?? null)}`;
        });
        return `  { ${entries.join(", ")} },`;
      });
      return `export interface Row {\n${members.join("\n")}\n}\n\nexport const rows: Row[] = [\n${items.join("\n")}\n];\n`;
    }
    default:
      throw new RangeError("Unexpected format");
  }
}
