import { hasText } from "../../../../../../lib/values";
const fencePattern = /^ {0,3}(`{3,}|~{3,})/u;

export function splitMarkdownLines(markdown: string) {
  return markdown.replaceAll(/\r\n?/gu, "\n").split("\n");
}

export function markLiteralLines(lines: readonly string[]) {
  const literal = lines.map(function startUnmarked() {
    return 0;
  });
  let blockNumber = 0;
  let start = 0;
  if (lines[0]?.trim() === "---") {
    const end = lines.findIndex(function closesFrontMatter(line, index) {
      return index > 0 && /^(?:---|\.\.\.)\s*$/u.test(line);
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
        hasText(fence) &&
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
      hasText(fence) &&
      fence[0] === openFence[0] &&
      fence.length >= openFence.length &&
      line.trim() === fence
    ) {
      openFence = undefined;
    }
  }
  return literal;
}

function isFenceLine(line: string) {
  return fencePattern.test(line);
}

export function isThematicBreak(line: string) {
  return /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/u.test(line);
}

export const listItemPattern = /^(\s*)([-*+]|\d{1,9}[.)])([ \t]+|$)(.*)$/u;

export const atxHeadingPattern = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/u;

export function trimClosingHashes(text: string) {
  return text.replace(/(?:^|[ \t]+)#+[ \t]*$/u, "").trim();
}

export function getSetextLevel(previousLine: string | undefined, line: string): 2 | 1 | undefined {
  if (previousLine === undefined || previousLine.trim() === "") return undefined;
  if (
    atxHeadingPattern.test(previousLine) ||
    listItemPattern.test(previousLine) ||
    isFenceLine(previousLine) ||
    /^\s*>/u.test(previousLine) ||
    isThematicBreak(previousLine) ||
    /^ {4,}/u.test(previousLine)
  ) {
    return undefined;
  }
  if (/^ {0,3}=+[ \t]*$/u.test(line)) return 1;
  if (/^ {0,3}-+[ \t]*$/u.test(line)) return 2;
  return undefined;
}
