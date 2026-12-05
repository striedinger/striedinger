export type RegexTokenKind =
  | "alternation"
  | "any"
  | "backreference"
  | "class"
  | "class-negated"
  | "control"
  | "digit"
  | "end"
  | "escaped"
  | "group-capture"
  | "group-close"
  | "group-lookahead"
  | "group-lookahead-negative"
  | "group-lookbehind"
  | "group-lookbehind-negative"
  | "group-modifiers"
  | "group-named"
  | "group-non-capturing"
  | "literal"
  | "named-backreference"
  | "not-digit"
  | "not-whitespace"
  | "not-word"
  | "not-word-boundary"
  | "property"
  | "property-negated"
  | "quantifier-exact"
  | "quantifier-min"
  | "quantifier-optional"
  | "quantifier-plus"
  | "quantifier-range"
  | "quantifier-star"
  | "start"
  | "unicode"
  | "whitespace"
  | "word"
  | "word-boundary";

export interface RegexToken {
  depth: number;
  kind: RegexTokenKind;
  lazy: boolean;
  /** The pattern source this token covers. */
  source: string;
  /** Detail such as a group number, a name, a character, or quantifier bounds. */
  value: string;
  maximum: string;
  /** Where the token starts in the pattern. */
  start: number;
}

const simpleEscapes: Partial<Record<string, RegexTokenKind>> = {
  B: "not-word-boundary",
  D: "not-digit",
  S: "not-whitespace",
  W: "not-word",
  b: "word-boundary",
  d: "digit",
  s: "whitespace",
  w: "word",
};

const controlEscapes: Partial<Record<string, string>> = {
  "0": "NUL",
  f: "FF",
  n: "LF",
  r: "CR",
  t: "TAB",
  v: "VT",
};

function token(
  kind: RegexTokenKind,
  source: string,
  depth: number,
  value = "",
  maximum = "",
): RegexToken {
  return { depth, kind, lazy: false, maximum, source, start: 0, value };
}

function formatCodePoint(codePoint: number) {
  return `U+${codePoint.toString(16).toUpperCase().padStart(4, "0")}`;
}

/** Reads the escape at `start` (a backslash) and returns its token and length. */
function readEscape(pattern: string, start: number, depth: number): RegexToken {
  const next = pattern[start + 1] ?? "";
  const simpleKind = simpleEscapes[next];
  if (simpleKind) return token(simpleKind, `\\${next}`, depth);
  const control = controlEscapes[next];
  if (control && !(next === "0" && /\d/.test(pattern[start + 2] ?? ""))) {
    return token("control", `\\${next}`, depth, control);
  }
  if (next === "c") {
    const letter = pattern[start + 2] ?? "";
    return token("control", `\\c${letter}`, depth, `Ctrl+${letter.toUpperCase()}`);
  }
  if (next === "x") {
    const hex = /^[\dA-Fa-f]{2}/.exec(pattern.slice(start + 2))?.[0];
    if (hex) return token("unicode", `\\x${hex}`, depth, formatCodePoint(Number.parseInt(hex, 16)));
  }
  if (next === "u") {
    const braced = /^\{([\dA-Fa-f]+)\}/.exec(pattern.slice(start + 2));
    if (braced?.[1]) {
      return token(
        "unicode",
        `\\u${braced[0]}`,
        depth,
        formatCodePoint(Number.parseInt(braced[1], 16)),
      );
    }
    const hex = /^[\dA-Fa-f]{4}/.exec(pattern.slice(start + 2))?.[0];
    if (hex) return token("unicode", `\\u${hex}`, depth, formatCodePoint(Number.parseInt(hex, 16)));
  }
  if (next === "p" || next === "P") {
    const property = /^\{([^}]*)\}/.exec(pattern.slice(start + 2));
    if (property) {
      return token(
        next === "p" ? "property" : "property-negated",
        `\\${next}${property[0]}`,
        depth,
        property[1] ?? "",
      );
    }
  }
  if (next === "k") {
    const name = /^<([^>]*)>/.exec(pattern.slice(start + 2));
    if (name) return token("named-backreference", `\\k${name[0]}`, depth, name[1] ?? "");
  }
  const reference = /^[1-9]\d*/.exec(pattern.slice(start + 1))?.[0];
  if (reference) return token("backreference", `\\${reference}`, depth, reference);
  return token("escaped", `\\${next}`, depth, next);
}

function readClass(pattern: string, start: number) {
  let index = start + 1;
  if (pattern[index] === "^") index += 1;
  if (pattern[index] === "]") index += 1;
  while (index < pattern.length) {
    const character = pattern[index];
    if (character === "\\") index += 2;
    else if (character === "]") return pattern.slice(start, index + 1);
    else index += 1;
  }
  return pattern.slice(start);
}

function readGroupOpening(pattern: string, start: number, groupNumber: number, depth: number) {
  const rest = pattern.slice(start);
  const named = /^\(\?<([^=!>][^>]*)>/.exec(rest);
  if (named) return token("group-named", named[0], depth, named[1] ?? "", String(groupNumber));
  const openings: [string, RegexTokenKind][] = [
    ["(?:", "group-non-capturing"],
    ["(?=", "group-lookahead"],
    ["(?!", "group-lookahead-negative"],
    ["(?<=", "group-lookbehind"],
    ["(?<!", "group-lookbehind-negative"],
  ];
  for (const [opening, kind] of openings) {
    if (rest.startsWith(opening)) return token(kind, opening, depth);
  }
  const modifiers = /^\(\?([ims]*(?:-[ims]+)?):/.exec(rest);
  if (modifiers) return token("group-modifiers", modifiers[0], depth, modifiers[1] ?? "");
  return token("group-capture", "(", depth, String(groupNumber));
}

function readQuantifier(pattern: string, start: number, depth: number): RegexToken | null {
  const character = pattern[start];
  if (character === "*") return token("quantifier-star", "*", depth);
  if (character === "+") return token("quantifier-plus", "+", depth);
  if (character === "?") return token("quantifier-optional", "?", depth);
  const braces = /^\{(\d+)(,(\d*))?\}/.exec(pattern.slice(start));
  if (!braces) return null;
  const [source, minimum = "", comma, maximum = ""] = braces;
  if (!comma) return token("quantifier-exact", source, depth, minimum);
  if (!maximum) return token("quantifier-min", source, depth, minimum);
  return token("quantifier-range", source, depth, minimum, maximum);
}

/** Splits a pattern into tokens that each get a plain-language explanation. */
export function explainRegex(pattern: string): RegexToken[] {
  const tokens: RegexToken[] = [];
  let index = 0;
  let depth = 0;
  let groupCount = 0;

  while (index < pattern.length) {
    const character = pattern[index] ?? "";
    let current: RegexToken;
    if (character === "\\") {
      current = readEscape(pattern, index, depth);
    } else if (character === "[") {
      const source = readClass(pattern, index);
      const negated = source.startsWith("[^");
      current = token(
        negated ? "class-negated" : "class",
        source,
        depth,
        source.slice(negated ? 2 : 1, source.endsWith("]") ? -1 : undefined),
      );
    } else if (character === "(") {
      const isCapturing =
        !pattern.startsWith("(?", index) || /^\(\?<[^=!]/.test(pattern.slice(index));
      if (isCapturing) groupCount += 1;
      current = readGroupOpening(pattern, index, groupCount, depth);
      depth += 1;
    } else if (character === ")") {
      depth = Math.max(0, depth - 1);
      current = token("group-close", ")", depth);
    } else if (character === "|") {
      current = token("alternation", "|", depth);
    } else if (character === ".") {
      current = token("any", ".", depth);
    } else if (character === "^") {
      current = token("start", "^", depth);
    } else if (character === "$") {
      current = token("end", "$", depth);
    } else {
      const quantifier = readQuantifier(pattern, index, depth);
      if (quantifier) {
        index += quantifier.source.length;
        const previous = tokens.at(-1);
        if (pattern[index] === "?") {
          quantifier.lazy = true;
          quantifier.source += "?";
          index += 1;
        }
        if (previous) quantifier.depth = previous.depth;
        quantifier.start = index - quantifier.source.length;
        tokens.push(quantifier);
        continue;
      }
      const codePoint = pattern.codePointAt(index) ?? 0;
      current = token(
        "literal",
        String.fromCodePoint(codePoint),
        depth,
        String.fromCodePoint(codePoint),
      );
    }
    current.start = index;
    tokens.push(current);
    index += current.source.length;
  }

  return tokens;
}
