import { markLiteralLines, splitMarkdownLines } from "./markdown-lines";

export type MarkdownLinkKind = "link" | "image" | "autolink" | "reference" | "definition";

export interface MarkdownLinkEntry {
  /** Unique within one extraction. */
  id: number;
  /** Whether the entry uses a reference label that no definition provides. */
  isBroken: boolean;
  /** Whether another link or image in the document points to the same URL. */
  isDuplicate: boolean;
  kind: MarkdownLinkKind;
  /** One-based line number. */
  line: number;
  text: string;
  url: string;
}

interface PendingReference {
  isImage: boolean;
  isShortcut: boolean;
  label: string;
  line: number;
  text: string;
}

const definitionPattern =
  /^ {0,3}\[([^\]]+)\]:[ \t]*<?([^\s>]+)>?(?:[ \t]+(?:"[^"]*"|'[^']*'|\([^)]*\)))?[ \t]*$/;
const inlineDestination = String.raw`\(\s*<?([^\s()<>]*(?:\([^\s()]*\)[^\s()<>]*)*)>?(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)`;
const inlineImagePattern = new RegExp(String.raw`!\[([^\]]*)\]${inlineDestination}`, "g");
const inlineLinkPattern = new RegExp(String.raw`\[([^\]]*)\]${inlineDestination}`, "g");
const referenceImagePattern = /!\[([^\]]*)\]\[([^\]]*)\]/g;
const referenceLinkPattern = /\[([^\]]+)\]\[([^\]]*)\]/g;
const shortcutReferencePattern = /(!?)\[([^\]]+)\](?![([:])/g;
const angleAutolinkPattern = /<((?:https?|ftp|mailto):[^\s<>]+|[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)>/gi;
const htmlAnchorPattern = /<a\s[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
const htmlImagePattern = /<img\s[^>]*?src\s*=\s*["']([^"']+)["'][^>]*>/gi;
const bareUrlPattern = /(?<![\w/(<"'=])(?:https?:\/\/|www\.)[^\s<>]*[^\s<>.,;:!?'")\]*_~]/gi;

function normalizeLabel(label: string) {
  return label.trim().replaceAll(/\s+/g, " ").toLowerCase();
}

/**
 * Lists every link, image, autolink, reference, and reference definition outside code, flags
 * references without a definition, and flags URLs that appear more than once.
 */
export function extractMarkdownLinks(markdown: string): MarkdownLinkEntry[] {
  const lines = splitMarkdownLines(markdown);
  const literal = markLiteralLines(lines);
  const definitions = new Map<string, string>();
  const entries: MarkdownLinkEntry[] = [];
  const references: PendingReference[] = [];

  lines.forEach(function scanLine(rawLine, index) {
    if (literal[index] !== 0) return;
    const lineNumber = index + 1;
    const definition = definitionPattern.exec(rawLine);
    if (definition) {
      const label = normalizeLabel(definition[1] ?? "");
      const url = definition[2] ?? "";
      if (!definitions.has(label)) definitions.set(label, url);
      entries.push({
        isBroken: false,
        id: entries.length,
        isDuplicate: false,
        kind: "definition",
        line: lineNumber,
        text: definition[1] ?? "",
        url,
      });
      return;
    }

    function addEntry(kind: MarkdownLinkKind, text: string, url: string) {
      entries.push({
        isBroken: false,
        id: entries.length,
        isDuplicate: false,
        kind,
        line: lineNumber,
        text: text.trim(),
        url,
      });
    }

    let line = rawLine.replaceAll(/(`+)[\s\S]*?\1/g, "");
    line = line.replaceAll(htmlImagePattern, function recordHtmlImage(match: string, url: string) {
      addEntry("image", /alt\s*=\s*["']([^"']*)["']/i.exec(match)?.[1] ?? "", url);
      return "";
    });
    line = line.replaceAll(
      htmlAnchorPattern,
      function recordHtmlLink(_match, url: string, text: string) {
        addEntry("link", text.replaceAll(/<[^>]+>/g, ""), url);
        return text;
      },
    );
    line = line.replaceAll(
      inlineImagePattern,
      function recordImage(_match, alt: string, url: string) {
        addEntry("image", alt, url);
        return alt;
      },
    );
    line = line.replaceAll(
      referenceImagePattern,
      function recordImageReference(_match, alt: string, label: string) {
        references.push({
          isImage: true,
          isShortcut: false,
          label: label || alt,
          line: lineNumber,
          text: alt,
        });
        return alt;
      },
    );
    line = line.replaceAll(
      inlineLinkPattern,
      function recordLink(_match, text: string, url: string) {
        addEntry("link", text, url);
        return text;
      },
    );
    line = line.replaceAll(
      referenceLinkPattern,
      function recordReference(_match, text: string, label: string) {
        references.push({
          isImage: false,
          isShortcut: false,
          label: label || text,
          line: lineNumber,
          text,
        });
        return text;
      },
    );
    line = line.replaceAll(angleAutolinkPattern, function recordAutolink(_match, url: string) {
      addEntry("autolink", url, url.includes(":") ? url : `mailto:${url}`);
      return "";
    });
    line = line.replaceAll(bareUrlPattern, function recordBareUrl(url: string) {
      addEntry("autolink", url, url.toLowerCase().startsWith("www.") ? `http://${url}` : url);
      return "";
    });
    for (const match of line.matchAll(shortcutReferencePattern)) {
      const text = match[2] ?? "";
      references.push({
        isImage: match[1] === "!",
        isShortcut: true,
        label: text,
        line: lineNumber,
        text,
      });
    }
  });

  for (const reference of references) {
    const url = definitions.get(normalizeLabel(reference.label));
    if (url === undefined && reference.isShortcut) continue;
    entries.push({
      isBroken: url === undefined,
      id: entries.length,
      isDuplicate: false,
      kind: reference.isImage ? "image" : "reference",
      line: reference.line,
      text: reference.text.trim(),
      url: url ?? "",
    });
  }

  const urlCounts = new Map<string, number>();
  for (const entry of entries) {
    if (entry.kind !== "definition" && entry.url) {
      urlCounts.set(entry.url, (urlCounts.get(entry.url) ?? 0) + 1);
    }
  }

  for (const entry of entries) {
    entry.isDuplicate = entry.kind !== "definition" && (urlCounts.get(entry.url) ?? 0) > 1;
  }
  return entries.toSorted(function byLine(first, second) {
    return first.line - second.line;
  });
}

function escapeCsvField(value: string | number) {
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Writes rows as RFC 4180 CSV with CRLF line endings. */
export function toCsv(rows: readonly (readonly (string | number)[])[]) {
  return rows
    .map(function formatRow(row) {
      return row.map(escapeCsvField).join(",");
    })
    .join("\r\n");
}
