import type { HLJSApi, LanguageFn } from "highlight.js";

import type { CodeLanguage } from "./format-code";

const languageLoaders: Readonly<Record<CodeLanguage, () => Promise<{ default: LanguageFn }>>> = {
  css() {
    return import("highlight.js/lib/languages/css");
  },
  html() {
    return import("highlight.js/lib/languages/xml");
  },
  javascript() {
    return import("highlight.js/lib/languages/javascript");
  },
  json() {
    return import("highlight.js/lib/languages/json");
  },
  sql() {
    return import("highlight.js/lib/languages/sql");
  },
  xml() {
    return import("highlight.js/lib/languages/xml");
  },
  yaml() {
    return import("highlight.js/lib/languages/yaml");
  },
};

const maximumHighlightCharacters = 200_000;
let toolsPromise: Promise<{ highlighter: HLJSApi; sanitize: (html: string) => string }> | undefined;

async function loadTools() {
  const [{ default: highlighter }, { default: DOMPurify }] = await Promise.all([
    import("highlight.js/lib/core"),
    import("dompurify"),
  ]);
  return {
    highlighter,
    sanitize(html: string) {
      return DOMPurify.sanitize(html, { ALLOWED_ATTR: ["class"], ALLOWED_TAGS: ["span"] });
    },
  };
}

/**
 * Highlights formatted code as sanitized HTML, loading highlight.js and only the grammar it needs on first use.
 * Returns `null` for code too long to highlight quickly.
 */
export async function highlightCode(code: string, language: CodeLanguage) {
  if (code.length > maximumHighlightCharacters) return null;
  toolsPromise ??= loadTools();
  const [{ highlighter, sanitize }, { default: grammar }] = await Promise.all([
    toolsPromise,
    languageLoaders[language](),
  ]);
  if (!highlighter.getLanguage(language)) highlighter.registerLanguage(language, grammar);
  return sanitize(highlighter.highlight(code, { ignoreIllegals: true, language }).value);
}
