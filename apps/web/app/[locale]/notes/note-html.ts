import { hasText } from "../../../lib/values";
const blockTags = new Set(["P", "H1", "H2", "H3", "PRE", "BLOCKQUOTE", "UL", "OL", "LI"]);
const inlineTags = new Set(["B", "I", "U", "S", "BR", "A", "IMG"]);
const renamedTags: Readonly<Record<string, string>> = {
  DEL: "S",
  DIV: "P",
  EM: "I",
  H4: "H3",
  H5: "H3",
  H6: "H3",
  STRIKE: "S",
  STRONG: "B",
};
const droppedTags = new Set([
  "SCRIPT",
  "STYLE",
  "IFRAME",
  "OBJECT",
  "EMBED",
  "TEMPLATE",
  "NOSCRIPT",
  "SVG",
  "MATH",
  "FORM",
  "INPUT",
  "BUTTON",
  "SELECT",
  "TEXTAREA",
  "META",
  "LINK",
  "HEAD",
  "TITLE",
]);
const safeImageSource = /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,[a-z0-9+/=\s]+$/iu;
const whitespacePattern = /\s+/gu;

export const emptyNoteHtml = "<h1><br></h1>";

export function isSafeNoteImageSource(source: string) {
  return safeImageSource.test(source);
}

export function sanitizeNoteHtml(html: string): string {
  const template = document.createElement("template");
  template.innerHTML = html;
  const output = document.createElement("div");
  appendSanitizedChildren(template.content, output);
  return output.innerHTML;
}

function appendSanitizedChildren<SourceType extends ParentNode, TargetType extends Element>(
  source: Readonly<SourceType>,
  target: Readonly<TargetType>,
) {
  for (const child of Array.from(source.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      target.append(child.textContent ?? "");
      continue;
    }
    if (!(child instanceof Element)) continue;
    const tagName = renamedTags[child.tagName] ?? child.tagName;
    if (droppedTags.has(tagName)) continue;
    if (!blockTags.has(tagName) && !inlineTags.has(tagName)) {
      appendSanitizedChildren(child, target);
      continue;
    }
    const element = createSanitizedElement(child, tagName);
    if (!element) continue;
    if (tagName !== "BR" && tagName !== "IMG") appendSanitizedChildren(child, element);
    target.append(element);
  }
}

function createSanitizedElement<SourceType extends Element>(
  source: Readonly<SourceType>,
  tagName: string,
): Element | null {
  if (tagName === "IMG") {
    const imageSource = source.getAttribute("src") ?? "";
    if (!isSafeNoteImageSource(imageSource)) return null;
    const image = document.createElement("img");
    image.setAttribute("src", imageSource);
    image.setAttribute("alt", source.getAttribute("alt")?.slice(0, 200) ?? "");
    const thumbnail = source instanceof HTMLElement ? source.dataset["thumbnail"] : undefined;
    if (hasText(thumbnail) && isSafeNoteImageSource(thumbnail)) {
      image.dataset["thumbnail"] = thumbnail;
    }
    return image;
  }
  const element = document.createElement(tagName.toLowerCase());
  if (tagName === "A") {
    const href = source.getAttribute("href") ?? "";
    if (!/^(?:https?:|mailto:)/iu.test(href)) return document.createElement("span");
    element.setAttribute("href", href);
    element.setAttribute("rel", "noopener noreferrer");
    element.setAttribute("target", "_blank");
  }
  if (tagName === "UL") {
    const listType = source instanceof HTMLElement ? source.dataset["type"] : undefined;
    if (listType === "checklist" || listType === "dashed") element.dataset["type"] = listType;
  }
  if (tagName === "LI" && source.closest("ul[data-type='checklist']")) {
    element.dataset["checked"] =
      source instanceof HTMLElement && source.dataset["checked"] === "true" ? "true" : "false";
  }
  return element;
}

export interface NoteSummary {
  readonly preview: string;
  readonly thumbnail: string | null;
  readonly title: string;
}

export function summarizeNoteHtml(html: string): NoteSummary {
  const template = document.createElement("template");
  template.innerHTML = html;
  const lines = collectTextLines(template.content);
  const image = template.content.querySelector("img");
  const thumbnail = image?.dataset["thumbnail"] ?? image?.getAttribute("src") ?? null;
  return {
    title: (lines[0] ?? "").slice(0, 200),
    preview: lines.slice(1).join(" ").slice(0, 240),
    thumbnail,
  };
}

export function noteHtmlToPlainText(html: string): string {
  const template = document.createElement("template");
  template.innerHTML = html;
  return collectTextLines(template.content, true).join("\n");
}

function collectTextLines<RootType extends ParentNode>(
  root: Readonly<RootType>,
  markChecklists = false,
): string[] {
  const lines: string[] = [];
  let currentLine = "";

  function flush() {
    const normalizedLine = currentLine.replaceAll(whitespacePattern, " ").trim();
    if (normalizedLine) lines.push(normalizedLine);
    currentLine = "";
  }

  function visit<NodeType extends Node>(node: Readonly<NodeType>) {
    if (node.nodeType === Node.TEXT_NODE) {
      currentLine += node.textContent ?? "";
      return;
    }
    if (!(node instanceof Element)) return;
    if (node.tagName === "BR") {
      flush();
      return;
    }
    const isBlock = blockTags.has(node.tagName) || node.tagName === "DIV";
    if (isBlock) flush();
    if (markChecklists && node.tagName === "LI") {
      const checked = node instanceof HTMLElement ? node.dataset["checked"] : undefined;
      if (checked === undefined)
        currentLine += node.parentElement?.tagName === "OL" ? `${listIndex(node)}. ` : "• ";
      else currentLine += checked === "true" ? "☑ " : "☐ ";
    }
    for (const child of Array.from(node.childNodes)) visit(child);
    if (isBlock) flush();
  }

  for (const child of Array.from(root.childNodes)) visit(child);
  flush();
  return lines;
}

function listIndex<ItemType extends Element>(item: Readonly<ItemType>) {
  return Array.from(item.parentElement?.children ?? []).indexOf(item) + 1;
}
