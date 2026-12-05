import type { HLJSApi, LanguageFn } from "highlight.js";

import { tokenizeHighlightedHtml } from "./code-tokens";

export const codeLanguages = {
  javascript: "JavaScript",
  typescript: "TypeScript",
  python: "Python",
  go: "Go",
  rust: "Rust",
  java: "Java",
  kotlin: "Kotlin",
  swift: "Swift",
  c: "C",
  cpp: "C++",
  csharp: "C#",
  php: "PHP",
  ruby: "Ruby",
  bash: "Bash",
  sql: "SQL",
  json: "JSON",
  yaml: "YAML",
  xml: "HTML / XML",
  css: "CSS",
  scss: "SCSS",
  markdown: "Markdown",
  dockerfile: "Dockerfile",
  diff: "Diff",
} as const;

export type CodeLanguage = keyof typeof codeLanguages;

export const codeLanguageIds = Object.keys(codeLanguages) as CodeLanguage[];

const languageLoaders: Readonly<Record<CodeLanguage, () => Promise<{ default: LanguageFn }>>> = {
  javascript: function loadJavascript() {
    return import("highlight.js/lib/languages/javascript");
  },
  typescript: function loadTypescript() {
    return import("highlight.js/lib/languages/typescript");
  },
  python: function loadPython() {
    return import("highlight.js/lib/languages/python");
  },
  go: function loadGo() {
    return import("highlight.js/lib/languages/go");
  },
  rust: function loadRust() {
    return import("highlight.js/lib/languages/rust");
  },
  java: function loadJava() {
    return import("highlight.js/lib/languages/java");
  },
  kotlin: function loadKotlin() {
    return import("highlight.js/lib/languages/kotlin");
  },
  swift: function loadSwift() {
    return import("highlight.js/lib/languages/swift");
  },
  c: function loadC() {
    return import("highlight.js/lib/languages/c");
  },
  cpp: function loadCpp() {
    return import("highlight.js/lib/languages/cpp");
  },
  csharp: function loadCsharp() {
    return import("highlight.js/lib/languages/csharp");
  },
  php: function loadPhp() {
    return import("highlight.js/lib/languages/php");
  },
  ruby: function loadRuby() {
    return import("highlight.js/lib/languages/ruby");
  },
  bash: function loadBash() {
    return import("highlight.js/lib/languages/bash");
  },
  sql: function loadSql() {
    return import("highlight.js/lib/languages/sql");
  },
  json: function loadJson() {
    return import("highlight.js/lib/languages/json");
  },
  yaml: function loadYaml() {
    return import("highlight.js/lib/languages/yaml");
  },
  xml: function loadXml() {
    return import("highlight.js/lib/languages/xml");
  },
  css: function loadCss() {
    return import("highlight.js/lib/languages/css");
  },
  scss: function loadScss() {
    return import("highlight.js/lib/languages/scss");
  },
  markdown: function loadMarkdown() {
    return import("highlight.js/lib/languages/markdown");
  },
  dockerfile: function loadDockerfile() {
    return import("highlight.js/lib/languages/dockerfile");
  },
  diff: function loadDiff() {
    return import("highlight.js/lib/languages/diff");
  },
};

let highlighterPromise: Promise<HLJSApi> | undefined;

/** Loads highlight.js with the supported languages, once, on first use. */
function loadHighlighter() {
  highlighterPromise ??= createHighlighter();
  return highlighterPromise;
}

async function createHighlighter() {
  const { default: highlighter } = await import("highlight.js/lib/core");
  const modules = await Promise.all(
    codeLanguageIds.map(function loadLanguage(id) {
      return languageLoaders[id]();
    }),
  );
  for (const [index, id] of codeLanguageIds.entries()) {
    const language = modules[index];
    if (language) highlighter.registerLanguage(id, language.default);
  }
  return highlighter;
}

/** Highlights code as token lines. `auto` guesses the language among the supported ones. */
export async function highlightCode(code: string, language: CodeLanguage | "auto") {
  const highlighter = await loadHighlighter();
  const result =
    language === "auto"
      ? highlighter.highlightAuto(code, codeLanguageIds)
      : highlighter.highlight(code, { language, ignoreIllegals: true });
  return {
    language: (result.language ?? "") as CodeLanguage | "",
    lines: tokenizeHighlightedHtml(result.value),
  };
}
