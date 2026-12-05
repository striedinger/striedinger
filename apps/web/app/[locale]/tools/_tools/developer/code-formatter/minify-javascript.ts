const regexKeywords = new Set([
  "await",
  "case",
  "delete",
  "do",
  "else",
  "in",
  "instanceof",
  "new",
  "of",
  "return",
  "throw",
  "typeof",
  "void",
  "yield",
]);

const regexPrecedingPunctuation = new Set("(,=:[!&|?{};+-*%<>~^");

function isWordCharacter(character: string) {
  return /[\w$\\]/.test(character) || character > "\u007F";
}

function readQuoted(source: string, start: number) {
  const quote = source[start];
  let index = start + 1;
  while (index < source.length && source[index] !== quote && source[index] !== "\n") {
    if (source[index] === "\\") index += 1;
    index += 1;
  }
  return source.slice(start, index + 1);
}

function readRegex(source: string, start: number) {
  let index = start + 1;
  let inClass = false;
  while (index < source.length && source[index] !== "\n") {
    const character = source[index];
    if (character === "\\") index += 1;
    else if (character === "[") inClass = true;
    else if (character === "]") inClass = false;
    else if (character === "/" && !inClass) break;
    index += 1;
  }
  index += 1;
  while (index < source.length && /[a-z]/i.test(source[index] ?? "")) index += 1;
  return source.slice(start, index);
}

/** Decides whether a `/` starts a regular expression, from the code before it. */
function startsRegex(output: string) {
  const trimmed = output.trimEnd();
  const previous = trimmed.at(-1);
  if (previous === undefined) return true;
  if (regexPrecedingPunctuation.has(previous)) return true;
  const word = /[\w$]+$/.exec(trimmed)?.[0];
  return word !== undefined && regexKeywords.has(word);
}

function needsSpace(previous: string, next: string) {
  if (isWordCharacter(previous) && isWordCharacter(next)) return true;
  if ((previous === "+" || previous === "-") && (next === "+" || next === "-")) return true;
  if (previous === "/" && (next === "/" || next === "*")) return true;
  return /\d/.test(previous) && next === ".";
}

/**
 * Minifies JavaScript without parsing it: removes comments (keeping `/*!` notices), indentation, blank lines, and
 * spaces around punctuation. Line breaks stay so automatic semicolon insertion is unaffected, and strings,
 * template literals, and regular expressions are copied as written.
 */
export function minifyJavaScript(source: string) {
  let output = "";
  let pendingSpace = false;
  let pendingNewline = false;
  const templateDepths: number[] = [];
  let braceDepth = 0;
  let index = 0;

  function emit(piece: string) {
    const previous = output.at(-1) ?? "";
    if (output !== "") {
      if (pendingNewline) output += "\n";
      else if (pendingSpace && needsSpace(previous, piece[0] ?? "")) output += " ";
    }
    pendingSpace = false;
    pendingNewline = false;
    output += piece;
  }

  function readTemplate(start: number) {
    let cursor = start;
    while (cursor < source.length) {
      const character = source[cursor];
      if (character === "\\") cursor += 2;
      else if (character === "`") return { end: cursor + 1, opensExpression: false };
      else if (character === "$" && source[cursor + 1] === "{") {
        return { end: cursor + 2, opensExpression: true };
      } else cursor += 1;
    }
    return { end: source.length, opensExpression: false };
  }

  function emitTemplateFrom(start: number, prefix: string) {
    const { end, opensExpression } = readTemplate(start);
    emit(prefix + source.slice(start, end));
    if (opensExpression) {
      templateDepths.push(braceDepth);
      braceDepth += 1;
    }
    return end;
  }

  while (index < source.length) {
    const character = source[index] ?? "";
    const next = source[index + 1];
    if (character === "/" && next === "/") {
      const end = source.indexOf("\n", index);
      index = end === -1 ? source.length : end;
    } else if (character === "/" && next === "*") {
      const end = source.indexOf("*/", index + 2);
      const stop = end === -1 ? source.length : end + 2;
      const comment = source.slice(index, stop);
      if (source[index + 2] === "!") emit(comment);
      else if (comment.includes("\n")) pendingNewline = true;
      else pendingSpace = true;
      index = stop;
    } else if (character === "\n") {
      pendingNewline = output !== "";
      index += 1;
    } else if (/\s/.test(character)) {
      pendingSpace = true;
      index += 1;
    } else if (character === '"' || character === "'") {
      const quoted = readQuoted(source, index);
      emit(quoted);
      index += quoted.length;
    } else if (character === "`") {
      index = emitTemplateFrom(index + 1, "`");
    } else if (character === "/" && startsRegex(output)) {
      const regex = readRegex(source, index);
      emit(regex);
      index += regex.length;
    } else if (character === "}" && templateDepths.at(-1) === braceDepth - 1) {
      templateDepths.pop();
      braceDepth -= 1;
      index = emitTemplateFrom(index + 1, "}");
    } else {
      if (character === "{") braceDepth += 1;
      if (character === "}") braceDepth -= 1;
      emit(character);
      index += 1;
    }
  }

  return output;
}
