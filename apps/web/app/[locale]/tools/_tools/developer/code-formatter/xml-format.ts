type XmlToken =
  | { kind: "text"; value: string }
  | { kind: "comment" | "cdata" | "declaration" | "doctype"; value: string }
  | { kind: "open"; name: string; value: string; selfClosing: boolean }
  | { kind: "close"; name: string; value: string };

export type XmlErrorKind = "mismatched-tag" | "unclosed-tag" | "unexpected-close" | "unterminated";

/** A well-formedness error at a 1-based line and column. */
export class XmlFormatError extends Error {
  readonly column: number;
  readonly kind: XmlErrorKind;
  readonly line: number;
  readonly tagName: string;

  constructor(kind: XmlErrorKind, tagName: string, line: number, column: number) {
    super(`${kind} ${tagName} at ${line}:${column}`);
    this.column = column;
    this.kind = kind;
    this.line = line;
    this.tagName = tagName;
  }
}

function locate(text: string, offset: number) {
  const before = text.slice(0, offset);
  const line = before.split("\n").length;
  return { line, column: offset - before.lastIndexOf("\n") };
}

function fail(text: string, offset: number, kind: XmlErrorKind, tagName: string): never {
  const { line, column } = locate(text, offset);
  throw new XmlFormatError(kind, tagName, line, column);
}

function readUntil(text: string, start: number, terminator: string, tagName: string) {
  const end = text.indexOf(terminator, start);
  if (end === -1) fail(text, start, "unterminated", tagName);
  return text.slice(start, end + terminator.length);
}

function readTag(text: string, start: number) {
  let index = start + 1;
  let quote = "";
  while (index < text.length) {
    const character = text[index];
    if (quote) {
      if (character === quote) quote = "";
    } else if (character === '"' || character === "'") quote = character;
    else if (character === ">") return text.slice(start, index + 1);
    index += 1;
  }
  return fail(text, start, "unterminated", /^<\/?([^\s/>]*)/.exec(text.slice(start))?.[1] ?? "");
}

function normalizeTag(tag: string) {
  return tag
    .replaceAll(/("[^"]*"|'[^']*')|\s*=\s*/g, function keepQuoted(_match: string, quoted?: string) {
      return quoted ?? "=";
    })
    .replaceAll(/("[^"]*"|'[^']*')|\s+/g, function collapseSpace(_match: string, quoted?: string) {
      return quoted ?? " ";
    })
    .replace(/\s+(\/?>)$/, "$1");
}

/** Splits XML into tokens and checks that every element is closed in order. */
function tokenizeXml(text: string) {
  const tokens: XmlToken[] = [];
  const openElements: { name: string; offset: number }[] = [];
  let index = 0;

  while (index < text.length) {
    if (text[index] !== "<") {
      const next = text.indexOf("<", index);
      const end = next === -1 ? text.length : next;
      tokens.push({ kind: "text", value: text.slice(index, end) });
      index = end;
      continue;
    }
    let raw: string;
    if (text.startsWith("<!--", index)) {
      raw = readUntil(text, index, "-->", "!--");
      tokens.push({ kind: "comment", value: raw });
    } else if (text.startsWith("<![CDATA[", index)) {
      raw = readUntil(text, index, "]]>", "![CDATA[");
      tokens.push({ kind: "cdata", value: raw });
    } else if (text.startsWith("<?", index)) {
      raw = readUntil(text, index, "?>", "?");
      tokens.push({ kind: "declaration", value: raw });
    } else if (text.startsWith("<!", index)) {
      raw = readTag(text, index);
      tokens.push({ kind: "doctype", value: normalizeTag(raw) });
    } else {
      raw = readTag(text, index);
      const name = /^<\/?([^\s/>]+)/.exec(raw)?.[1] ?? "";
      if (raw.startsWith("</")) {
        const open = openElements.pop();
        if (!open) fail(text, index, "unexpected-close", name);
        if (open.name !== name) fail(text, index, "mismatched-tag", open.name);
        tokens.push({ kind: "close", name, value: `</${name}>` });
      } else {
        const selfClosing = raw.endsWith("/>");
        if (!selfClosing) openElements.push({ name, offset: index });
        tokens.push({ kind: "open", name, value: normalizeTag(raw), selfClosing });
      }
    }
    index += raw.length;
  }

  const unclosed = openElements.at(-1);
  if (unclosed) fail(text, unclosed.offset, "unclosed-tag", unclosed.name);
  return tokens;
}

/** Indents XML, one element per line, keeping elements that hold only text on one line. */
export function formatXml(text: string, indentUnit: string) {
  const tokens = tokenizeXml(text).filter(function hasContent(token) {
    return token.kind !== "text" || token.value.trim() !== "";
  });
  const lines: string[] = [];
  let depth = 0;

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!token) continue;
    const indent = indentUnit.repeat(depth);
    if (token.kind === "open" && !token.selfClosing) {
      const next = tokens[index + 1];
      const afterNext = tokens[index + 2];
      if (next?.kind === "close") {
        lines.push(`${indent}${token.value}${next.value}`);
        index += 1;
      } else if (next?.kind === "text" && afterNext?.kind === "close") {
        lines.push(`${indent}${token.value}${next.value.trim()}${afterNext.value}`);
        index += 2;
      } else {
        lines.push(`${indent}${token.value}`);
        depth += 1;
      }
    } else if (token.kind === "close") {
      depth = Math.max(0, depth - 1);
      lines.push(`${indentUnit.repeat(depth)}${token.value}`);
    } else {
      lines.push(`${indent}${token.kind === "text" ? token.value.trim() : token.value}`);
    }
  }

  return lines.join("\n");
}

/** Removes comments and whitespace between tags, keeping text content as written. */
export function minifyXml(text: string) {
  return tokenizeXml(text)
    .filter(function isKept(token) {
      if (token.kind === "comment") return false;
      return token.kind !== "text" || token.value.trim() !== "";
    })
    .map(function readValue(token) {
      return token.value;
    })
    .join("");
}
