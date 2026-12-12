import type { JsonValue } from "../../../../json/types";

import { hasText } from "../../../../../../lib/values";
import { isJsonArray } from "../../../../json/types";
import { inferCellValue } from "../shared/infer-cell-value";
import { getOwnProperty, setOwnProperty } from "../shared/own-property";

interface XmlElement {
  readonly attributes: readonly (readonly [string, string])[];
  readonly children: readonly (XmlElement | string)[];
  readonly name: string;
}
interface XmlBuilder {
  readonly attributes: Array<[string, string]>;
  readonly children: Array<XmlBuilder | string>;
  readonly name: string;
}

export class XmlSyntaxError extends Error {
  readonly line: number;

  constructor(line: number) {
    super(`Invalid XML on line ${line}`);
    this.name = "XmlSyntaxError";
    this.line = line;
  }
}

const namedEntities: Readonly<Record<string, string>> = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  quot: '"',
};

const maximumCodePoint = 0x10_ff_ff;

function decodeEntities(text: string) {
  return text.replaceAll(
    /&(#x[\da-f]+|#\d+|[a-z]+);/giu,
    function decodeEntity(match, entity: string) {
      if (entity.startsWith("#")) {
        const codePoint =
          entity[1] === "x" || entity[1] === "X"
            ? Number.parseInt(entity.slice(2), 16)
            : Number(entity.slice(1));
        return codePoint <= maximumCodePoint ? String.fromCodePoint(codePoint) : match;
      }
      return getOwnProperty(namedEntities, entity) ?? match;
    },
  );
}

function parseXml(text: string): XmlElement {
  let index = 0;
  const stack: XmlBuilder[] = [{ name: "#document", attributes: [], children: [] }];

  function fail(): never {
    throw new XmlSyntaxError(text.slice(0, index).split("\n").length);
  }

  function skipPast(terminator: string) {
    const end = text.indexOf(terminator, index);
    if (end === -1) fail();
    const skipped = text.slice(index, end);
    index = end + terminator.length;
    return skipped;
  }

  while (index < text.length) {
    const current = stack.at(-1);
    if (!current) fail();
    if (text[index] !== "<") {
      const end = text.indexOf("<", index);
      const raw = text.slice(index, end === -1 ? text.length : end);
      if (raw.trim()) {
        if (stack.length === 1) fail();
        current.children.push(decodeEntities(raw));
      }
      index = end === -1 ? text.length : end;
      continue;
    }
    if (text.startsWith("<!--", index)) {
      index += 4;
      skipPast("-->");
    } else if (text.startsWith("<![CDATA[", index)) {
      index += 9;
      current.children.push(skipPast("]]>"));
    } else if (text.startsWith("<?", index)) {
      index += 2;
      skipPast("?>");
    } else if (text.startsWith("<!", index)) {
      index += 2;
      let depth = 1;
      while (index < text.length && depth > 0) {
        if (text[index] === "<") depth += 1;
        if (text[index] === ">") depth -= 1;
        index += 1;
      }
    } else if (text.startsWith("</", index)) {
      index += 2;
      const name = skipPast(">").trim();
      if (name !== current.name || stack.length === 1) fail();
      stack.pop();
    } else {
      index += 1;
      const match = /^([^\s/>]+)/u.exec(text.slice(index, index + 1_000));
      if (!hasText(match?.[1])) fail();
      const element: XmlBuilder = { name: match[1], attributes: [], children: [] };
      index += match[1].length;
      for (;;) {
        while (/\s/u.test(text.charAt(index))) index += 1;
        if (text.startsWith("/>", index)) {
          index += 2;
          current.children.push(element);
          break;
        }
        if (text[index] === ">") {
          index += 1;
          current.children.push(element);
          stack.push(element);
          break;
        }
        const attribute = /^([^\s=/>]+)\s*=\s*("([^"]*)"|'([^']*)')/u.exec(
          text.slice(index, index + 100_000),
        );
        if (!hasText(attribute?.[1])) fail();
        element.attributes.push([attribute[1], decodeEntities(attribute[3] ?? attribute[4] ?? "")]);
        index += attribute[0].length;
      }
    }
  }
  const root = stack[0];
  if (stack.length !== 1 || !root) fail();
  const documentRoot: XmlElement = root;
  const elements = documentRoot.children.filter(function isElement(child): child is XmlElement {
    return typeof child !== "string";
  });
  const [documentElement] = elements;
  if (elements.length !== 1 || !documentElement) fail();
  return documentElement;
}

export function xmlToJson(text: string, inferTypes: boolean): JsonValue {
  const root = parseXml(text);
  function convertText(value: string): JsonValue {
    return inferTypes ? inferCellValue(value) : value;
  }
  function convert(element: XmlElement): JsonValue {
    const childElements = element.children.filter(function isElement(child): child is XmlElement {
      return typeof child !== "string";
    });
    const textContent = element.children
      .filter(function isText(child): child is string {
        return typeof child === "string";
      })
      .join("")
      .trim();
    if (element.attributes.length === 0 && childElements.length === 0) {
      return textContent === "" ? null : convertText(textContent);
    }
    const result: Record<string, JsonValue> = {};
    for (const [name, value] of element.attributes) {
      setOwnProperty(result, `@${name}`, convertText(value));
    }
    for (const child of childElements) {
      const converted = convert(child);
      const existing = getOwnProperty(result, child.name);
      if (existing === undefined) setOwnProperty(result, child.name, converted);
      else if (Array.isArray(existing)) existing.push(converted);
      else setOwnProperty(result, child.name, [existing, converted]);
    }
    if (textContent) setOwnProperty(result, "#text", convertText(textContent));
    return result;
  }
  const jsonDocument: Record<string, JsonValue> = {};
  setOwnProperty(jsonDocument, root.name, convert(root));
  return jsonDocument;
}

function toXmlName(name: string) {
  const cleaned = name.replaceAll(/[^\w.\-·À-￿]/gu, "_");
  return /^[A-Za-z_À-￿]/u.test(cleaned) && !/^xml/iu.test(cleaned) ? cleaned : `_${cleaned}`;
}

function escapeXml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function isAttribute([key, item]: readonly [string, JsonValue]) {
  return key.startsWith("@") && (item === null || typeof item !== "object");
}

function scalarText(value: JsonValue) {
  return typeof value === "string" ? value : JSON.stringify(value);
}

export function jsonToXml(value: JsonValue): string {
  const lines = ['<?xml version="1.0" encoding="UTF-8"?>'];

  function writeElement(name: string, current: JsonValue, depth: number) {
    const indent = "  ".repeat(depth);
    const tag = toXmlName(name);
    if (isJsonArray(current)) {
      for (const item of current) writeElement(name, item, depth);
      return;
    }
    if (current === null) {
      lines.push(`${indent}<${tag}/>`);
      return;
    }
    if (typeof current !== "object") {
      lines.push(`${indent}<${tag}>${escapeXml(scalarText(current))}</${tag}>`);
      return;
    }
    const entries = Object.entries(current);
    const attributes = entries
      .filter(function filterIsAttribute(entryValue: readonly [string, JsonValue]) {
        return isAttribute(entryValue);
      })
      .map(function writeAttribute([key, item]: readonly [string, JsonValue]) {
        return ` ${toXmlName(key.slice(1))}="${escapeXml(item === null ? "" : scalarText(item))}"`;
      })
      .join("");
    const text = current["#text"];
    const children = entries.filter(function isChild(entry: readonly [string, JsonValue]) {
      return entry[0] !== "#text" && !isAttribute(entry);
    });
    if (children.length === 0) {
      lines.push(
        text === undefined
          ? `${indent}<${tag}${attributes}/>`
          : `${indent}<${tag}${attributes}>${escapeXml(scalarText(text))}</${tag}>`,
      );
      return;
    }
    lines.push(`${indent}<${tag}${attributes}>`);
    if (text !== undefined) lines.push(`${indent}  ${escapeXml(scalarText(text))}`);
    for (const [key, child] of children) writeElement(key, child, depth + 1);
    lines.push(`${indent}</${tag}>`);
  }

  if (value !== null && typeof value === "object" && !isJsonArray(value)) {
    const keys = Object.keys(value);
    const [onlyKey] = keys;
    const onlyValue = onlyKey === undefined ? undefined : value[onlyKey];
    if (
      keys.length === 1 &&
      hasText(onlyKey) &&
      onlyValue !== undefined &&
      !isJsonArray(onlyValue)
    ) {
      writeElement(onlyKey, onlyValue, 0);
      return lines.join("\n");
    }
    writeElement("root", value, 0);
    return lines.join("\n");
  }
  if (isJsonArray(value)) {
    writeElement("rows", { row: value }, 0);
    return lines.join("\n");
  }
  writeElement("root", value, 0);
  return lines.join("\n");
}
