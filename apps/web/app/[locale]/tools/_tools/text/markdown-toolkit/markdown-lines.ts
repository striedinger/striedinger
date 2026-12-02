const fencePattern = /^ {0,3}(`{3,}|~{3,})/;

/** Splits Markdown into lines with LF endings. */
export function splitMarkdownLines(markdown: string) {
  return markdown.replaceAll(/\r\n?/g, "\n").split("\n");
}

/**
 * Numbers the blocks whose content is never Markdown, fenced code (fences included) and YAML
 * front matter: each line gets its block's number, or 0 outside them.
 */
export function markLiteralLines(lines: readonly string[]) {
  const literal = lines.map(function startUnmarked() {
    return 0;
  });
  let blockNumber = 0;
  let start = 0;
  if (lines[0]?.trim() === "---") {
    const end = lines.findIndex(function closesFrontMatter(line, index) {
      return index > 0 && /^(?:---|\.\.\.)\s*$/.test(line);
    });
    if (end > 0) {
      blockNumber += 1;
      literal.fill(blockNumber, 0, end + 1);
      start = end + 1;
    }
  }

  let openFence: string | undefined;
  for (let index = start; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    const fence = fencePattern.exec(line)?.[1];
    if (openFence === undefined) {
      if (
        fence &&
        !(fence.startsWith("`") && line.slice(line.indexOf(fence) + fence.length).includes("`"))
      ) {
        openFence = fence;
        blockNumber += 1;
        literal[index] = blockNumber;
      }
      continue;
    }
    literal[index] = blockNumber;
    if (
      fence &&
      fence[0] === openFence[0] &&
      fence.length >= openFence.length &&
      line.trim() === fence
    ) {
      openFence = undefined;
    }
  }
  return literal;
}

/** Whether a line is a fence that opens or closes a code block. */
function isFenceLine(line: string) {
  return fencePattern.test(line);
}

/** Whether a line is a thematic break such as `---` or `* * *`. */
export function isThematicBreak(line: string) {
  return /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/.test(line);
}

/** Matches a bullet or ordered list item: indentation, marker, spacing, and content. */
export const listItemPattern = /^(\s*)([-*+]|\d{1,9}[.)])([ \t]+|$)(.*)$/;

/** Matches an ATX heading: hashes and the raw text after them. */
export const atxHeadingPattern = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;

/** Removes an ATX heading's optional closing hashes. */
export function trimClosingHashes(text: string) {
  return text.replace(/(?:^|[ \t]+)#+[ \t]*$/, "").trim();
}

/** Whether `line` underlines the previous line as a setext heading, and at which level. */
export function getSetextLevel(previousLine: string | undefined, line: string) {
  if (previousLine === undefined || previousLine.trim() === "") return undefined;
  if (
    atxHeadingPattern.test(previousLine) ||
    listItemPattern.test(previousLine) ||
    isFenceLine(previousLine) ||
    /^\s*>/.test(previousLine) ||
    isThematicBreak(previousLine) ||
    /^ {4,}/.test(previousLine)
  ) {
    return undefined;
  }
  if (/^ {0,3}=+[ \t]*$/.test(line)) return 1;
  if (/^ {0,3}-+[ \t]*$/.test(line)) return 2;
  return undefined;
}
