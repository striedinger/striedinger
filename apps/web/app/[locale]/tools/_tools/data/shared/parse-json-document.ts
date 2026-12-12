import type { JsonValue } from "../../../../json/types";

import { parseJsonValue } from "../../../../json/json-value";

export interface JsonSyntaxError {
  readonly column: number;
  readonly found: string;
  readonly line: number;
}

export type JsonDocumentResult =
  | { readonly status: "empty" }
  | { readonly status: "invalid"; readonly error: JsonSyntaxError }
  | { readonly status: "valid"; readonly value: JsonValue };

export function parseJsonDocument(text: string): JsonDocumentResult {
  if (!text.trim()) return { status: "empty" };
  try {
    return { status: "valid", value: parseJsonValue(text) };
  } catch {
    return { status: "invalid", error: locateJsonSyntaxError(text) };
  }
}

function findJsonErrorOffset(text: string): number {
  let index = 0;
  const containers: Array<"array" | "object"> = [];

  function skipWhitespace() {
    while (index < text.length && " \t\n\r".includes(text.charAt(index))) index += 1;
  }

  function readString(): boolean {
    if (text[index] !== '"') return false;
    index += 1;
    while (index < text.length) {
      const character = text.charAt(index);
      if (character === '"') {
        index += 1;
        return true;
      }
      if ((character.codePointAt(0) ?? 0) < 0x20) return false;
      if (character === "\\") {
        const escaped = text.charAt(index + 1);
        if (escaped === "u") {
          if (!/^[\da-f]{4}$/iu.test(text.slice(index + 2, index + 6))) {
            index += 2;
            return false;
          }
          index += 6;
          continue;
        }
        if (!'"\\/bfnrt'.includes(escaped) || escaped === "") {
          index += 1;
          return false;
        }
        index += 2;
        continue;
      }
      index += 1;
    }
    return false;
  }

  function readScalar(): boolean {
    const rest = text.slice(index, index + 5);
    for (const literal of ["true", "false", "null"]) {
      if (rest.startsWith(literal)) {
        index += literal.length;
        return true;
      }
    }
    const match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/u.exec(
      text.slice(index, index + 400),
    );
    if (!match) return false;
    index += match[0].length;
    return true;
  }

  function readValue(): boolean {
    for (;;) {
      skipWhitespace();
      const character = text[index];
      if (character === "{") {
        index += 1;
        skipWhitespace();
        if (text[index] === "}") {
          index += 1;
          return true;
        }
        containers.push("object");
        if (!readKey()) return false;
        continue;
      }
      if (character === "[") {
        index += 1;
        skipWhitespace();
        if (text[index] === "]") {
          index += 1;
          return true;
        }
        containers.push("array");
        continue;
      }
      if (character === '"') return readString();
      return readScalar();
    }
  }

  function readKey(): boolean {
    skipWhitespace();
    if (!readString()) return false;
    skipWhitespace();
    if (text[index] !== ":") return false;
    index += 1;
    return true;
  }

  if (!readValue()) return index;
  for (;;) {
    skipWhitespace();
    const container = containers.at(-1);
    if (container === undefined) return index < text.length ? index : -1;
    const closing = container === "object" ? "}" : "]";
    if (text[index] === closing) {
      index += 1;
      containers.pop();
      continue;
    }
    if (text[index] !== ",") return index;
    index += 1;
    if (container === "object" && !readKey()) return index;
    if (!readValue()) return index;
  }
}

function locateJsonSyntaxError(text: string): JsonSyntaxError {
  const offset = Math.max(0, findJsonErrorOffset(text));
  const before = text.slice(0, offset);
  const lineStart = before.lastIndexOf("\n") + 1;
  return {
    line: before.split("\n").length,
    column: offset - lineStart + 1,
    found: text.charAt(offset),
  };
}
