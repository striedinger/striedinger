import type { HLJSApi } from "highlight.js";
import type * as CommonModule from "highlight.js/lib/common";

type RenderMarkdown = <HighlighterType extends HLJSApi>(
  markdown: string,
  highlighter: Readonly<HighlighterType> | undefined,
) => string;

let rendererPromise: Promise<RenderMarkdown> | undefined;
let highlighterPromise: Promise<HLJSApi> | undefined;

const safeImageSource = /^(?:https:|blob:|data:image\/(?:png|jpe?g|gif|webp|avif|svg\+xml);)/iu;
const fencedCodePattern = /^ {0,3}(?:`{3,}|~{3,})/mu;
const maximumHighlightCharacters = 20_000;

function escapeHtml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function createRenderer(): Promise<RenderMarkdown> {
  const [{ Marked }, { default: DOMPurify }] = await Promise.all([
    import("marked"),
    import("dompurify"),
  ]);
  let activeHighlighter: HLJSApi | undefined;
  const marked = new Marked({
    gfm: true,
    renderer: {
      code({ lang, text }: { readonly lang?: string | undefined; readonly text: string }) {
        const highlighter = activeHighlighter;
        if (!highlighter || text.length > maximumHighlightCharacters) return false;
        const language = /^\S*/u.exec(lang ?? "")?.[0] ?? "";
        if (!language || !highlighter.getLanguage(language)) return false;
        const highlighted = highlighter.highlight(text, { ignoreIllegals: true, language }).value;
        return `<pre><code class="hljs language-${escapeHtml(language)}">${highlighted}</code></pre>\n`;
      },
    },
  });

  DOMPurify.addHook("afterSanitizeAttributes", function restrictResources<
    NodeType extends Element,
  >(node: Readonly<NodeType>) {
    if (node.tagName === "IMG") {
      const source = node.getAttribute("src") ?? "";
      if (!safeImageSource.test(source)) node.removeAttribute("src");
      node.setAttribute("loading", "lazy");
      node.setAttribute("decoding", "async");
      node.setAttribute("referrerpolicy", "no-referrer");
    }
    if (node.tagName === "A" && /^https?:/iu.test(node.getAttribute("href") ?? "")) {
      node.setAttribute("target", "_blank");
      node.setAttribute("rel", "noopener noreferrer nofollow");
    }
  });

  return function renderMarkdown(markdown, highlighter) {
    activeHighlighter = highlighter;
    const html = marked.parse(markdown, { async: false });
    return DOMPurify.sanitize(html, {
      FORBID_ATTR: ["style"],
      FORBID_TAGS: ["style", "form", "iframe", "object", "embed"],
    });
  };
}

function loadHighlighter() {
  highlighterPromise ??= import("highlight.js/lib/common").then(function selectHighlighter<
    ModuleType extends typeof CommonModule,
  >(module: Readonly<ModuleType>) {
    return module.default;
  });
  return highlighterPromise;
}

export async function renderMarkdownToHtml(markdown: string) {
  rendererPromise ??= createRenderer();
  const [render, highlighter] = await Promise.all([
    rendererPromise,
    fencedCodePattern.test(markdown) ? loadHighlighter() : highlighterPromise,
  ]);
  return render(markdown, highlighter);
}
