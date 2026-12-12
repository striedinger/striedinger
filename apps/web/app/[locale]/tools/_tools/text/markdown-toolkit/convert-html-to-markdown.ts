export interface HtmlToMarkdownOptions {
  readonly bullet: "-" | "*" | "+";
  readonly gfmTables: boolean;
  readonly headingStyle: "atx" | "setext";
}

function getCellAlignment<CellType extends HTMLTableCellElement>(cell: Readonly<CellType>) {
  const alignment = (cell.getAttribute("align") ?? cell.style.textAlign).toLowerCase();
  if (alignment === "center") return ":---:";
  if (alignment === "right") return "---:";
  if (alignment === "left") return ":---";
  return "---";
}

export async function convertHtmlToMarkdown(html: string, options: HtmlToMarkdownOptions) {
  const [{ default: TurndownService }, { default: DOMPurify }] = await Promise.all([
    import("turndown"),
    import("dompurify"),
  ]);
  const sanitized = DOMPurify.sanitize(html, { FORBID_TAGS: ["style", "form"] });
  const service = new TurndownService({
    bulletListMarker: options.bullet,
    codeBlockStyle: "fenced",
    emDelimiter: "*",
    headingStyle: options.headingStyle,
    strongDelimiter: "**",
  });
  service.remove(["script", "noscript", "template"]);
  service.addRule("strikethrough", {
    filter: ["del", "s"],
    replacement(content) {
      return `~~${content}~~`;
    },
  });
  service.addRule("taskListItem", {
    filter<NodeType extends HTMLElement>(node: Readonly<NodeType>) {
      return node instanceof HTMLInputElement && node.type === "checkbox";
    },
    replacement<NodeType extends HTMLElement>(_content: string, node: Readonly<NodeType>) {
      return node instanceof HTMLInputElement && node.checked ? "[x] " : "[ ] ";
    },
  });

  if (options.gfmTables) {
    service.addRule("table", {
      filter: "table",
      replacement<NodeType extends HTMLElement>(_content: string, node: Readonly<NodeType>) {
        if (!(node instanceof HTMLTableElement)) return "";
        const rows = [...node.rows].map(function convertRow<RowType extends HTMLTableRowElement>(
          row: Readonly<RowType>,
        ) {
          return [...row.cells].map(function convertCell<CellType extends HTMLTableCellElement>(
            cell: Readonly<CellType>,
          ) {
            return service
              .turndown(cell.innerHTML)
              .replaceAll(/\s*\n+\s*/gu, " ")
              .replaceAll("|", String.raw`\|`);
          });
        });
        const header = rows[0] ?? [];
        const columnCount = Math.max(
          ...rows.map(function countCells(row: readonly string[]) {
            return row.length;
          }),
        );
        const firstRowCells = [...(node.rows[0]?.cells ?? [])];
        const delimiter = Array.from({ length: columnCount }, function alignColumn(_, column) {
          const cell = firstRowCells[column];
          return cell ? getCellAlignment(cell) : "---";
        });
        const lines = [header, delimiter, ...rows.slice(1)].map(function formatRow(
          row: readonly string[],
        ) {
          const cells = Array.from({ length: columnCount }, function fillCell(_, column) {
            return row[column] ?? "";
          });
          return `| ${cells.join(" | ")} |`;
        });
        return `\n\n${lines.join("\n")}\n\n`;
      },
    });
  } else {
    service.keep(["table"]);
  }

  return service.turndown(sanitized).trim();
}
