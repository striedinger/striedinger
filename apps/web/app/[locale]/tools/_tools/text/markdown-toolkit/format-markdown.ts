import {
  atxHeadingPattern,
  getSetextLevel,
  isThematicBreak,
  listItemPattern,
  markLiteralLines,
  splitMarkdownLines,
  trimClosingHashes,
} from "./markdown-lines";

export interface MarkdownFormatOptions {
  readonly alignTables: boolean;
  readonly atxHeadings: boolean;
  readonly blankLinesAroundBlocks: boolean;
  readonly bullet: "-" | "*" | "+";
  readonly collapseBlankLines: boolean;
  readonly emphasis: "*" | "_";
  readonly renumberLists: boolean;
  readonly trimTrailingSpaces: boolean;
}

type BlockKind = "blank" | "code" | "heading" | "list" | "quote" | "rule" | "table" | "text";

interface FormattedLine {
  readonly block: number;
  readonly kind: BlockKind;
  readonly text: string;
}

const tableDelimiterPattern = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/u;

function isTableRow(line: string) {
  return line.includes("|") && line.trim() !== "";
}

function splitTableCells(line: string) {
  const trimmed = line
    .trim()
    .replace(/^\|/u, "")
    .replace(/(?<!\\)\|$/u, "");
  return trimmed.split(/(?<!\\)\|/u).map(function trimCell(cell) {
    return cell.trim();
  });
}

function displayWidth(text: string) {
  let width = 0;
  for (const character of text) {
    width += /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦\u{1F300}-\u{1FAFF}\u{20000}-\u{3FFFD}]/u.test(
      character,
    )
      ? 2
      : 1;
  }
  return width;
}

type ColumnAlignment = "left" | "center" | "right" | "none";

function getAlignment(delimiter: string): ColumnAlignment {
  const starts = delimiter.startsWith(":");
  const ends = delimiter.endsWith(":");
  if (starts && ends) return "center";
  if (ends) return "right";
  if (starts) return "left";
  return "none";
}

function padCell(text: string, width: number, alignment: ColumnAlignment) {
  const padding = Math.max(0, width - displayWidth(text));
  if (alignment === "right") return " ".repeat(padding) + text;
  if (alignment === "center") {
    const left = Math.floor(padding / 2);
    return " ".repeat(left) + text + " ".repeat(padding - left);
  }
  return text + " ".repeat(padding);
}

function formatTable(rows: readonly string[]) {
  const cells = rows.map(function mapSplitTableCells(entryValue) {
    return splitTableCells(entryValue);
  });
  const alignments = (cells[1] ?? []).map(function mapGetAlignment(entryValue) {
    return getAlignment(entryValue);
  });
  const columnCount = Math.max(
    ...cells.map(function countColumns(row: readonly string[]) {
      return row.length;
    }),
  );
  const widths = Array.from({ length: columnCount }, function measureColumn(_, column) {
    return Math.max(
      3,
      ...cells.map(function measureCell(row: readonly string[], rowIndex) {
        return rowIndex === 1 ? 0 : displayWidth(row[column] ?? "");
      }),
    );
  });
  return cells.map(function formatRow(row: readonly string[], rowIndex) {
    const formattedCells = widths.map(function formatCell(width, column) {
      const alignment = alignments[column] ?? "none";
      if (rowIndex === 1) {
        const dashes = "-".repeat(
          width - (alignment === "center" ? 2 : alignment === "none" ? 0 : 1),
        );
        if (alignment === "center") return `:${dashes}:`;
        if (alignment === "left") return `:${dashes}`;
        if (alignment === "right") return `${dashes}:`;
        return dashes;
      }
      return padCell(row[column] ?? "", width, alignment);
    });
    return `| ${formattedCells.join(" | ")} |`;
  });
}

function normalizeEmphasis(line: string, marker: "*" | "_") {
  return line
    .split(/(`+[^`]*`+)/u)
    .map(function formatSegment(segment, index) {
      if (index % 2 === 1) return segment;
      return segment
        .replaceAll(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/gu, `${marker}${marker}$2${marker}${marker}`)
        .replaceAll(
          /(?<![\w*\\])([*_])(?=[^\s*_])(.+?)(?<=[^\s*_\\])\1(?![\w*])/gu,
          `${marker}$2${marker}`,
        );
    })
    .join("");
}

function formatTrailingSpaces(line: string, nextLine: string | undefined) {
  const isHardBreak = / {2,}$/u.test(line) && line.trim() !== "" && Boolean(nextLine?.trim());
  return isHardBreak ? `${line.trimEnd()}  ` : line.trimEnd();
}

const separatedKinds: ReadonlySet<BlockKind> = new Set(["code", "heading", "rule", "table"]);

function needsBlankLineBetween(previous: FormattedLine, next: FormattedLine) {
  if (previous.kind === "blank" || next.kind === "blank" || previous.block === next.block)
    return false;
  if (separatedKinds.has(previous.kind) || separatedKinds.has(next.kind)) return true;
  return previous.kind !== next.kind && next.kind !== "text";
}

export function formatMarkdown(markdown: string, options: MarkdownFormatOptions) {
  const lines = splitMarkdownLines(markdown);
  const literal = markLiteralLines(lines);
  const output: FormattedLine[] = [];
  const listCounters = new Map<number, number>();
  let block = 0;
  let previousKind = "blank" as BlockKind;

  function push(kind: BlockKind, text: string, continuesBlock: boolean) {
    if (!continuesBlock) block += 1;
    output.push({ block, kind, text });
    previousKind = kind;
  }

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    const nextLine = lines[index + 1];

    if (literal[index] !== 0) {
      push("code", line, index > 0 && literal[index - 1] === literal[index]);
      continue;
    }

    if (line.trim() === "") {
      push("blank", "", false);
      continue;
    }

    if (
      options.atxHeadings &&
      nextLine !== undefined &&
      literal[index + 1] === 0 &&
      getSetextLevel(line, nextLine)
    ) {
      push("heading", `${"#".repeat(getSetextLevel(line, nextLine) ?? 1)} ${line.trim()}`, false);
      index += 1;
      continue;
    }

    const heading = atxHeadingPattern.exec(line);
    if (heading) {
      const text = trimClosingHashes(heading[2] ?? "");
      push("heading", options.atxHeadings ? `${heading[1]} ${text}`.trimEnd() : line, false);
      listCounters.clear();
      continue;
    }

    if (isThematicBreak(line)) {
      push("rule", line.trim(), false);
      listCounters.clear();
      continue;
    }

    if (
      isTableRow(line) &&
      tableDelimiterPattern.test(nextLine ?? "") &&
      (nextLine ?? "").includes("-")
    ) {
      const rows = [line, nextLine ?? ""];
      let rowIndex = index + 2;
      while (
        rowIndex < lines.length &&
        literal[rowIndex] === 0 &&
        isTableRow(lines[rowIndex] ?? "")
      ) {
        rows.push(lines[rowIndex] ?? "");
        rowIndex += 1;
      }
      const formattedRows = options.alignTables ? formatTable(rows) : rows;
      formattedRows.forEach(function pushRow(row, rowNumber) {
        push("table", row, rowNumber > 0);
      });
      index = rowIndex - 1;
      continue;
    }

    const listItem = listItemPattern.exec(line);
    if (listItem && (listItem[3] !== "" || listItem[4] === "")) {
      const indent = (listItem[1] ?? "").replaceAll("\t", "    ").length;
      for (const counterIndent of listCounters.keys()) {
        if (counterIndent > indent) listCounters.delete(counterIndent);
      }
      let marker = listItem[2] ?? "-";
      if (/^\d/u.test(marker)) {
        const number = Number(marker.slice(0, -1));
        const previous = listCounters.get(indent);
        const value = options.renumberLists && previous !== undefined ? previous + 1 : number;
        listCounters.set(indent, value);
        marker = `${value}${marker.at(-1)}`;
      } else {
        listCounters.delete(indent);
        marker = options.bullet;
      }
      const content = normalizeEmphasis(listItem[4] ?? "", options.emphasis);
      push(
        "list",
        `${listItem[1]}${marker}${listItem[3] ?? ""}${content}`,
        output.findLast(function findLastIsNotBlank(entryValue) {
          return isNotBlank(entryValue);
        })?.kind === "list",
      );
      continue;
    }

    const isIndented = /^(?: {2,}|\t)/u.test(line);
    const continuesList =
      previousKind === "list" ||
      (isIndented &&
        output.findLast(function findLastIsNotBlank(entryValue) {
          return isNotBlank(entryValue);
        })?.kind === "list");
    if (!continuesList) listCounters.clear();
    let kind: BlockKind = "text";
    if (continuesList) kind = "list";
    else if (/^ {0,3}>/u.test(line)) kind = "quote";
    push(kind, normalizeEmphasis(line, options.emphasis), continuesList || previousKind === kind);
  }

  return assembleLines(output, options);
}

function isNotBlank(line: FormattedLine) {
  return line.kind !== "blank";
}

function getNextLineInBlock(output: readonly FormattedLine[], index: number) {
  const next = output[index + 1];
  return next?.block === output[index]?.block ? next?.text : undefined;
}

function assembleLines(output: readonly FormattedLine[], options: MarkdownFormatOptions) {
  const result: string[] = [];
  let previous: FormattedLine | undefined;
  for (const [index, line] of output.entries()) {
    if (options.blankLinesAroundBlocks && previous && needsBlankLineBetween(previous, line)) {
      result.push("");
    }
    const text =
      options.trimTrailingSpaces && line.kind !== "code"
        ? formatTrailingSpaces(line.text, getNextLineInBlock(output, index))
        : line.text;
    if (
      line.kind === "blank" &&
      options.collapseBlankLines &&
      (result.length === 0 || result.at(-1) === "")
    ) {
      continue;
    }
    result.push(text);
    previous = line;
  }
  while (options.collapseBlankLines && result.at(-1) === "") result.pop();
  return result.join("\n") + (options.collapseBlankLines ? "\n" : "");
}
