export interface CodeToken {
  readonly scope: string;
  readonly text: string;
}

const htmlEntities: Readonly<Record<string, string>> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#x27;": "'",
  "&#39;": "'",
};

function decodeEntities(text: string) {
  return text.replaceAll(/&(?:amp|lt|gt|quot|#x27|#39);/gu, function decodeEntity(entity) {
    return htmlEntities[entity] ?? entity;
  });
}

function readScope(classNames: string) {
  return classNames
    .split(/\s+/u)
    .filter(Boolean)
    .map(function stripPrefix(className) {
      return className.replace(/^hljs-/u, "").replace(/_+$/u, "");
    })
    .join(".");
}

export function tokenizeHighlightedHtml(html: string) {
  const lines: CodeToken[][] = [[]];
  const scopes: string[] = [];
  const pattern = /<span class="([^"]*)">|<\/span>|([^<]+)/gu;
  for (const match of html.matchAll(pattern)) {
    if (match[1] !== undefined) {
      scopes.push(readScope(match[1]));
    } else if (match[2] === undefined) {
      scopes.pop();
    } else {
      const scope = scopes.at(-1) ?? "";
      const pieces = decodeEntities(match[2]).split("\n");
      for (const [index, piece] of pieces.entries()) {
        if (index > 0) lines.push([]);
        if (piece) lines.at(-1)?.push({ scope, text: piece });
      }
    }
  }
  return lines;
}

export function tokenizePlainText(code: string): CodeToken[][] {
  return code.split("\n").map(function toLine(line) {
    return line ? [{ scope: "", text: line }] : [];
  });
}

export function expandTabs(code: string, tabSize: number) {
  return code
    .replaceAll("\r\n", "\n")
    .split("\n")
    .map(function expandLine(line) {
      let column = 0;
      let expanded = "";
      for (const character of line) {
        if (character === "\t") {
          const spaces = tabSize - (column % tabSize);
          expanded += " ".repeat(spaces);
          column += spaces;
        } else {
          expanded += character;
          column += 1;
        }
      }
      return expanded;
    })
    .join("\n");
}

interface WrappedLine {
  readonly lineNumber: number | undefined;
  readonly tokens: readonly CodeToken[];
}

export function countCharacters(text: string) {
  return Array.from(text).length;
}

export function wrapTokenLines(lines: readonly Readonly<CodeToken[]>[], columns: number) {
  const rows: WrappedLine[] = [];
  for (const [index, line] of lines.entries()) {
    let row: CodeToken[] = [];
    let width = 0;
    let rowCount = 0;
    for (const token of line) {
      let characters = Array.from(token.text);
      while (characters.length > 0) {
        const room = columns > 0 ? columns - width : characters.length;
        if (room <= 0) {
          rows.push({ lineNumber: rowCount === 0 ? index + 1 : undefined, tokens: row });
          rowCount += 1;
          row = [];
          width = 0;
          continue;
        }
        const piece = characters.slice(0, room);
        row.push({ scope: token.scope, text: piece.join("") });
        width += piece.length;
        characters = characters.slice(room);
      }
    }
    if (row.length > 0 || rowCount === 0) {
      rows.push({ lineNumber: rowCount === 0 ? index + 1 : undefined, tokens: row });
    }
  }
  return rows;
}
