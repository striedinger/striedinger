import { hasText } from "../../../lib/values";
export type SvgTokenKind =
  | "attribute"
  | "comment"
  | "meta"
  | "punctuation"
  | "tag"
  | "text"
  | "value";

export interface SvgToken {
  readonly kind: SvgTokenKind;
  readonly start: number;
  text: string;
}

const tagPattern = /^(<\/?)([^\s/>]*)/u;
const insideTagPattern = /^(?:(\s+)|(\/?>)|(=)|("[^"]*"?|'[^']*'?)|([^\s=/>"']+)|([\s\S]))/u;

export function tokenizeSvg(source: string): SvgToken[] {
  const tokens: SvgToken[] = [];
  let index = 0;

  function push(kind: SvgTokenKind, text: string) {
    if (!text) return;
    const previous = tokens.at(-1);
    if (previous?.kind === kind) previous.text += text;
    else tokens.push({ kind, start: index, text });
    index += text.length;
  }

  while (index < source.length) {
    const rest = source.slice(index);
    if (!rest.startsWith("<")) {
      const nextTag = rest.indexOf("<");
      push("text", nextTag === -1 ? rest : rest.slice(0, nextTag));
      continue;
    }
    if (rest.startsWith("<!--")) {
      const end = rest.indexOf("-->");
      push("comment", end === -1 ? rest : rest.slice(0, end + 3));
      continue;
    }
    if (rest.startsWith("<?") || rest.startsWith("<!")) {
      const end = rest.indexOf(">");
      push("meta", end === -1 ? rest : rest.slice(0, end + 1));
      continue;
    }
    const [, opening = "<", name = ""] = tagPattern.exec(rest) ?? [];
    push("punctuation", opening);
    push("tag", name);
    index = tokenizeInsideTag(source, index, push);
  }
  return tokens;
}

function tokenizeInsideTag(
  source: string,
  start: number,
  push: (kind: SvgTokenKind, text: string) => void,
) {
  let index = start;
  while (index < source.length) {
    const match = insideTagPattern.exec(source.slice(index));
    if (!match) break;
    const [text, whitespace, closing, equals, value, attribute] = match;
    index += text.length;
    if (hasText(whitespace)) push("text", text);
    else if (hasText(closing)) {
      push("punctuation", text);
      return index;
    } else if (hasText(equals)) push("punctuation", text);
    else if (hasText(value)) push("value", text);
    else if (hasText(attribute)) push("attribute", text);
    else {
      if (text === "<") return index - 1;
      push("text", text);
    }
  }
  return index;
}

export function encodeSvgTokenLines(tokens: readonly Readonly<SvgToken>[]) {
  const lines: string[] = [];
  let line: string[] = [];
  for (const token of tokens) {
    const parts = token.text.split("\n");
    for (let index = 0; index < parts.length; index += 1) {
      if (index > 0) {
        lines.push(line.join("\u0002"));
        line = [];
      }
      const part = parts[index];
      if (hasText(part)) line.push(`${token.kind}\u0001${part}`);
    }
  }
  lines.push(line.join("\u0002"));
  return lines;
}
