export type MarkdownFormat =
  | "bold"
  | "italic"
  | "heading"
  | "link"
  | "bulletList"
  | "numberedList"
  | "code"
  | "quote"
  | "table";

export interface TextSelection {
  selectionEnd: number;
  selectionStart: number;
  text: string;
}

function wrapSelection(selection: TextSelection, before: string, after = before): TextSelection {
  const { selectionEnd, selectionStart, text } = selection;
  const selected = text.slice(selectionStart, selectionEnd);
  const isWrapped =
    text.slice(selectionStart - before.length, selectionStart) === before &&
    text.slice(selectionEnd, selectionEnd + after.length) === after;
  if (isWrapped) {
    return {
      selectionEnd: selectionEnd - before.length,
      selectionStart: selectionStart - before.length,
      text:
        text.slice(0, selectionStart - before.length) +
        selected +
        text.slice(selectionEnd + after.length),
    };
  }
  return {
    selectionEnd: selectionEnd + before.length,
    selectionStart: selectionStart + before.length,
    text: text.slice(0, selectionStart) + before + selected + after + text.slice(selectionEnd),
  };
}

function transformSelectedLines(
  selection: TextSelection,
  transform: (lines: string[]) => string[],
): TextSelection {
  const { selectionEnd, selectionStart, text } = selection;
  const lineStart = text.lastIndexOf("\n", selectionStart - 1) + 1;
  const nextBreak = text.indexOf(
    "\n",
    Math.max(selectionEnd - (selectionEnd > selectionStart ? 1 : 0), selectionStart),
  );
  const lineEnd = nextBreak === -1 ? text.length : nextBreak;
  const replaced = transform(text.slice(lineStart, lineEnd).split("\n")).join("\n");
  return {
    selectionEnd: lineStart + replaced.length,
    selectionStart: lineStart,
    text: text.slice(0, lineStart) + replaced + text.slice(lineEnd),
  };
}

function togglePrefix(
  selection: TextSelection,
  pattern: RegExp,
  prefix: (index: number) => string,
) {
  return transformSelectedLines(selection, function toggleLines(lines) {
    const contentLines = lines.filter(function hasText(line) {
      return line.trim() !== "";
    });
    const allPrefixed =
      contentLines.length > 0 &&
      contentLines.every(function isPrefixed(line) {
        return pattern.test(line);
      });
    let number = 0;
    return lines.map(function toggleLine(line) {
      if (line.trim() === "" && lines.length > 1) return line;
      if (allPrefixed) return line.replace(pattern, "");
      number += 1;
      return prefix(number) + line.replace(pattern, "");
    });
  });
}

function cycleHeading(selection: TextSelection) {
  return transformSelectedLines(selection, function cycleLines(lines) {
    return lines.map(function cycleLine(line) {
      const level = /^(#{1,6}) /.exec(line)?.[1]?.length ?? 0;
      const content = line.replace(/^#{1,6} /, "");
      return level >= 3 ? content : `${"#".repeat(level + 1)} ${content}`;
    });
  });
}

function insertLink(selection: TextSelection): TextSelection {
  const { selectionEnd, selectionStart, text } = selection;
  const selected = text.slice(selectionStart, selectionEnd);
  if (/^(?:https?:\/\/|mailto:)\S+$/i.test(selected)) {
    return {
      selectionEnd: selectionStart + 1,
      selectionStart: selectionStart + 1,
      text: `${text.slice(0, selectionStart)}[](${selected})${text.slice(selectionEnd)}`,
    };
  }
  const urlStart = selectionStart + selected.length + 3;
  return {
    selectionEnd: urlStart + "https://".length,
    selectionStart: urlStart,
    text: `${text.slice(0, selectionStart)}[${selected}](https://)${text.slice(selectionEnd)}`,
  };
}

function insertBlock(selection: TextSelection, block: string, cursorOffset: number): TextSelection {
  const { selectionEnd, selectionStart, text } = selection;
  const before = text.slice(0, selectionStart);
  const leading =
    before === "" || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const inserted = leading + block + "\n";
  const cursor = selectionStart + leading.length + cursorOffset;
  return {
    selectionEnd: cursor,
    selectionStart: cursor,
    text: before + inserted + text.slice(selectionEnd),
  };
}

/**
 * Applies a toolbar format to the selected text, toggling it off where it is already applied,
 * and returns the new text with the selection to restore.
 */
export function applyMarkdownFormat(
  selection: TextSelection,
  format: MarkdownFormat,
  columnLabel: string,
): TextSelection {
  switch (format) {
    case "bold":
      return wrapSelection(selection, "**");
    case "italic":
      return wrapSelection(selection, "*");
    case "code": {
      const selected = selection.text.slice(selection.selectionStart, selection.selectionEnd);
      if (!selected.includes("\n")) return wrapSelection(selection, "`");
      return insertBlock({ ...selection, text: selection.text }, `\`\`\`\n${selected}\n\`\`\``, 3);
    }
    case "heading":
      return cycleHeading(selection);
    case "link":
      return insertLink(selection);
    case "bulletList":
      return togglePrefix(selection, /^(?:[-*+]) /, function bullet() {
        return "- ";
      });
    case "numberedList":
      return togglePrefix(selection, /^\d+\. /, function numbered(index) {
        return `${index}. `;
      });
    case "quote":
      return togglePrefix(selection, /^> ?/, function quote() {
        return "> ";
      });
    case "table": {
      const header = `| ${columnLabel} 1 | ${columnLabel} 2 |`;
      return insertBlock(selection, `${header}\n| --- | --- |\n|  |  |`, 2);
    }
  }
}

/** Counts the words a reader sees, leaving out link targets and Markdown syntax. */
export function countMarkdownWords(markdown: string, locale: string) {
  const readable = markdown
    .replaceAll(/\]\([^)]*\)/g, "]")
    .replaceAll(/^ {0,3}\[[^\]]+\]:.*$/gm, "")
    .replaceAll(/<[^>]+>/g, " ");
  let words = 0;
  for (const segment of new Intl.Segmenter(locale, { granularity: "word" }).segment(readable)) {
    if (segment.isWordLike) words += 1;
  }
  return words;
}

function escapeHtml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const standaloneStyles = `body{max-width:46rem;margin:0 auto;padding:2rem 1.25rem;font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#1d1d1f;background:#fff}
h1,h2,h3,h4,h5,h6{line-height:1.25;margin:1.6em 0 .6em}h1,h2{padding-bottom:.3em;border-bottom:1px solid #e5e5ea}
a{color:#0a66d6}img{max-width:100%;height:auto}hr{border:0;border-top:1px solid #e5e5ea;margin:2em 0}
code{font:.9em ui-monospace,SFMono-Regular,Menlo,monospace;background:#f2f2f7;padding:.15em .35em;border-radius:4px}
pre{background:#f2f2f7;padding:1em;border-radius:8px;overflow:auto}pre code{background:none;padding:0}
blockquote{margin:1em 0;padding:0 1em;color:#6e6e73;border-left:4px solid #d1d1d6}
table{border-collapse:collapse;display:block;overflow:auto}th,td{border:1px solid #d1d1d6;padding:.4em .8em}th{background:#f2f2f7}
li>input[type=checkbox]{margin-right:.4em}
@media (prefers-color-scheme:dark){body{color:#f5f5f7;background:#000}code,pre,th{background:#1c1c1e}h1,h2,hr{border-color:#38383a}th,td{border-color:#38383a}blockquote{color:#98989d;border-color:#48484a}a{color:#4da3ff}}`;

/** Wraps sanitized HTML in a complete document with minimal readable styling. */
export function buildStandaloneHtml(bodyHtml: string, title: string, language: string) {
  return `<!DOCTYPE html>
<html lang="${escapeHtml(language)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${standaloneStyles}</style>
</head>
<body>
${bodyHtml}
</body>
</html>
`;
}

/** The text of the document's first heading, for a title or file name. */
export function getDocumentTitle(markdown: string) {
  const heading = /^ {0,3}#{1,6}[ \t]+(.+?)[ \t#]*$/m.exec(markdown)?.[1];
  return heading?.replaceAll(/[*_`[\]]|\]\([^)]*\)/g, "").trim();
}
