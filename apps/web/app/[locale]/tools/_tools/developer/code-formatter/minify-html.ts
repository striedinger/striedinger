import { minifyCss } from "./minify-css";

const rawTextElements = new Set(["pre", "textarea", "script", "style"]);

const blockElements = new Set([
  "address",
  "article",
  "aside",
  "base",
  "blockquote",
  "body",
  "br",
  "caption",
  "col",
  "colgroup",
  "dd",
  "details",
  "dialog",
  "div",
  "dl",
  "dt",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "head",
  "header",
  "hgroup",
  "hr",
  "html",
  "li",
  "link",
  "main",
  "meta",
  "nav",
  "noscript",
  "ol",
  "optgroup",
  "option",
  "p",
  "script",
  "section",
  "style",
  "summary",
  "table",
  "tbody",
  "td",
  "template",
  "tfoot",
  "th",
  "thead",
  "title",
  "tr",
  "ul",
  "!doctype",
]);

interface HtmlTag {
  name: string;
  isClosing: boolean;
}

function readTagName(tag: string): HtmlTag {
  const match = /^<(\/?)([^\s/>]+)/.exec(tag);
  return { isClosing: match?.[1] === "/", name: (match?.[2] ?? "").toLowerCase() };
}

/** Collapses whitespace between attributes, leaving quoted attribute values as written. */
function compactTag(tag: string) {
  return tag
    .replaceAll(/("[^"]*"|'[^']*')|\s*=\s*/g, function keepQuoted(_match: string, quoted?: string) {
      return quoted ?? "=";
    })
    .replaceAll(/("[^"]*"|'[^']*')|\s+/g, function collapseSpace(_match: string, quoted?: string) {
      return quoted ?? " ";
    })
    .replace(/\s+>$/, ">");
}

function readTag(html: string, start: number) {
  let index = start + 1;
  let quote = "";
  while (index < html.length) {
    const character = html[index];
    if (quote) {
      if (character === quote) quote = "";
    } else if (character === '"' || character === "'") quote = character;
    else if (character === ">") break;
    index += 1;
  }
  return html.slice(start, index + 1);
}

function isBlockBoundary(tag: string | undefined) {
  return tag !== undefined && blockElements.has(readTagName(tag).name);
}

/**
 * Minifies HTML by removing comments (keeping conditional comments) and collapsing whitespace. Whitespace-only
 * text next to block-level tags is removed; elsewhere it becomes one space, so inline layout is unchanged. The
 * contents of `pre`, `textarea`, and `script` are kept as written, and `style` contents are minified as CSS.
 */
export function minifyHtml(html: string) {
  const pieces: string[] = [];
  let index = 0;
  let previousTag: string | undefined;

  while (index < html.length) {
    if (html.startsWith("<!--", index)) {
      const end = html.indexOf("-->", index + 4);
      const stop = end === -1 ? html.length : end + 3;
      if (html.startsWith("<!--[if", index) || html.startsWith("<!--<![endif]", index)) {
        pieces.push(html.slice(index, stop));
      }
      index = stop;
      continue;
    }
    if (html[index] === "<" && /[!/a-z]/i.test(html[index + 1] ?? "")) {
      const tag = readTag(html, index);
      const { name, isClosing } = readTagName(tag);
      pieces.push(compactTag(tag));
      index += tag.length;
      previousTag = tag;
      if (!isClosing && rawTextElements.has(name) && !tag.endsWith("/>")) {
        const closing = new RegExp(`</${name}\\s*>`, "i");
        const match = closing.exec(html.slice(index));
        const contentEnd = match ? index + match.index : html.length;
        const content = html.slice(index, contentEnd);
        pieces.push(name === "style" ? minifyCss(content) : content);
        index = contentEnd;
      }
      continue;
    }
    const nextTag = html.indexOf("<", index + 1);
    const end = nextTag === -1 ? html.length : nextTag;
    const text = html.slice(index, end);
    const followingTag = html[end] === "<" ? readTag(html, end) : undefined;
    index = end;
    if (text.trim() === "") {
      const isEdge = previousTag === undefined || followingTag === undefined;
      if (!isEdge && !isBlockBoundary(previousTag) && !isBlockBoundary(followingTag))
        pieces.push(" ");
      continue;
    }
    let collapsed = text.replaceAll(/\s+/g, " ");
    if (isBlockBoundary(previousTag)) collapsed = collapsed.trimStart();
    if (isBlockBoundary(followingTag)) collapsed = collapsed.trimEnd();
    pieces.push(collapsed);
  }

  return pieces.join("").trim();
}
