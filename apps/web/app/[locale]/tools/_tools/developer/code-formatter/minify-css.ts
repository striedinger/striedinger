const noSpaceAfterTopLevel = new Set(["{", "}", ";", ",", ">", "~", "+", ":"]);
const noSpaceBeforeTopLevel = new Set(["{", "}", ";", ",", ">", "~", "+", "!", ")"]);
const noSpaceAfterNested = new Set(["(", ","]);
const noSpaceBeforeNested = new Set([",", ")"]);

function readQuoted(text: string, start: number) {
  const quote = text[start];
  let index = start + 1;
  while (index < text.length && text[index] !== quote) {
    if (text[index] === "\\") index += 1;
    if (text[index] === "\n") break;
    index += 1;
  }
  return text.slice(start, index + 1);
}

/** Tells a declaration's colon from a pseudo-class in a nested selector by what ends the statement. */
function endsDeclaration(css: string, index: number) {
  const delimiter = /[;{}]/g;
  delimiter.lastIndex = index;
  return delimiter.exec(css)?.[0] !== "{";
}

/**
 * Minifies CSS by removing comments (keeping `/*!` notices) and whitespace that does not change meaning. Strings,
 * the spaces that `calc()` needs around `+` and `-`, and the space before `(` in media queries are kept.
 */
export function minifyCss(css: string) {
  let output = "";
  let pendingSpace = false;
  let depth = 0;
  let braceDepth = 0;
  let index = 0;

  function emit(piece: string, isDeclarationColon = false) {
    const first = piece[0] ?? "";
    const previous = output.at(-1) ?? "";
    if (pendingSpace && output !== "") {
      const noSpaceAfter = depth > 0 ? noSpaceAfterNested : noSpaceAfterTopLevel;
      const noSpaceBefore = depth > 0 ? noSpaceBeforeNested : noSpaceBeforeTopLevel;
      const followsNotice = output.endsWith("*/");
      if (
        !noSpaceAfter.has(previous) &&
        !noSpaceBefore.has(first) &&
        !isDeclarationColon &&
        !followsNotice
      ) {
        output += " ";
      }
    }
    pendingSpace = false;
    if (first === "}" && previous === ";") output = output.slice(0, -1);
    output += piece;
  }

  while (index < css.length) {
    const character = css[index] ?? "";
    if (character === "/" && css[index + 1] === "*") {
      const end = css.indexOf("*/", index + 2);
      const stop = end === -1 ? css.length : end + 2;
      if (css[index + 2] === "!") {
        emit(css.slice(index, stop));
      } else {
        pendingSpace = true;
      }
      index = stop;
    } else if (character === '"' || character === "'") {
      const quoted = readQuoted(css, index);
      emit(quoted);
      index += quoted.length;
    } else if (/\s/.test(character)) {
      pendingSpace = true;
      index += 1;
    } else {
      if (character === ")") depth = Math.max(0, depth - 1);
      if (character === "}") braceDepth = Math.max(0, braceDepth - 1);
      emit(
        character,
        character === ":" && braceDepth > 0 && depth === 0 && endsDeclaration(css, index),
      );
      if (character === "(") depth += 1;
      if (character === "{") braceDepth += 1;
      index += 1;
    }
  }

  return output;
}
