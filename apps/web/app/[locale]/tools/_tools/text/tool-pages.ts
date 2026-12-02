import type { ToolPageLoaders } from "../tool-page-types";

export const textToolPages: ToolPageLoaders = {
  "markdown-editor": function loadMarkdownEditor() {
    return import("./markdown-editor/markdown-editor-page");
  },
  "markdown-toolkit": function loadMarkdownToolkit() {
    return import("./markdown-toolkit/markdown-toolkit-page");
  },
  "text-cleaner": function loadTextCleaner() {
    return import("./text-cleaner/text-cleaner-page");
  },
  "find-replace": function loadFindReplace() {
    return import("./find-replace/find-replace-page");
  },
  "word-counter": function loadWordCounter() {
    return import("./word-counter/word-counter-page");
  },
  "text-extractor": function loadTextExtractor() {
    return import("./text-extractor/text-extractor-page");
  },
  "lorem-ipsum": function loadLoremIpsum() {
    return import("./lorem-ipsum/lorem-ipsum-page");
  },
  "case-converter": function loadCaseConverter() {
    return import("./case-converter/case-converter-page");
  },
  "fancy-text": function loadFancyText() {
    return import("./fancy-text/fancy-text-page");
  },
  "text-redactor": function loadTextRedactor() {
    return import("./text-redactor/text-redactor-page");
  },
  "whitespace-visualizer": function loadWhitespaceVisualizer() {
    return import("./whitespace-visualizer/whitespace-visualizer-page");
  },
};
