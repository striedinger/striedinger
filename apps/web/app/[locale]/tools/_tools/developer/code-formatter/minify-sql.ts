function readQuoted(text: string, start: number) {
  const quote = text[start];
  let index = start + 1;
  while (index < text.length) {
    if (text[index] === quote) {
      if (text[index + 1] === quote) index += 2;
      else break;
    } else index += 1;
  }
  return text.slice(start, index + 1);
}

/** Puts SQL on one line, removing comments and extra whitespace outside strings and quoted identifiers. */
export function minifySql(sql: string) {
  let output = "";
  let pendingSpace = false;
  let index = 0;

  function emit(piece: string) {
    const previous = output.at(-1) ?? "";
    const first = piece[0] ?? "";
    if (pendingSpace && output !== "" && previous !== "(" && first !== ")" && first !== ",") {
      output += " ";
    }
    pendingSpace = false;
    output += piece;
  }

  while (index < sql.length) {
    const character = sql[index] ?? "";
    if (character === "-" && sql[index + 1] === "-") {
      const end = sql.indexOf("\n", index);
      index = end === -1 ? sql.length : end;
      pendingSpace = true;
    } else if (character === "/" && sql[index + 1] === "*") {
      const end = sql.indexOf("*/", index + 2);
      index = end === -1 ? sql.length : end + 2;
      pendingSpace = true;
    } else if (character === "'" || character === '"' || character === "`") {
      const quoted = readQuoted(sql, index);
      emit(quoted);
      index += quoted.length;
    } else if (/\s/.test(character)) {
      pendingSpace = true;
      index += 1;
    } else {
      emit(character);
      if (character === ",") pendingSpace = true;
      index += 1;
    }
  }
  return output;
}
