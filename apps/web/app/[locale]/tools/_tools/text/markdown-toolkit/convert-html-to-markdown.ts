export interface HtmlToMarkdownOptions {
  bullet: "-" | "*" | "+";
  gfmTables: boolean;
  headingStyle: "atx" | "setext";
}

function getCellAlignment(cell: HTMLTableCellElement) {
  const alignment = (cell.getAttribute("align") ?? cell.style.textAlign).toLowerCase();
  if (alignment === "center") return ":---:";
  if (alignment === "right") return "---:";
  if (alignment === "left") return ":---";
  return "---";
}

/**
 * Converts HTML to Markdown after sanitizing it with DOMPurify. turndown and DOMPurify load on
 * first use. Tables become GitHub tables when asked and stay HTML otherwise.
 */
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
    filter(node) {
      return node instanceof HTMLInputElement && node.type === "checkbox";
    },
    replacement(_content, node) {
      return node instanceof HTMLInputElement && node.checked ? "[x] " : "[ ] ";
    },
  });

  if (options.gfmTables) {
    service.addRule("table", {
      filter: "table",
      replacement(_content, node) {
        if (!(node instanceof HTMLTableElement)) return "";
        const rows = [...node.rows].map(function convertRow(row) {
          return [...row.cells].map(function convertCell(cell) {
            return service
              .turndown(cell.innerHTML)
              .replaceAll(/\s*\n+\s*/g, " ")
              .replaceAll("|", String.raw`\|`);
          });
        });
        const header = rows[0] ?? [];
        const columnCount = Math.max(
          ...rows.map(function countCells(row) {
            return row.length;
          }),
        );
        const firstRowCells = [...(node.rows[0]?.cells ?? [])];
        const delimiter = Array.from({ length: columnCount }, function alignColumn(_, column) {
          const cell = firstRowCells[column];
          return cell ? getCellAlignment(cell) : "---";
        });
        const lines = [header, delimiter, ...rows.slice(1)].map(function formatRow(row) {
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
