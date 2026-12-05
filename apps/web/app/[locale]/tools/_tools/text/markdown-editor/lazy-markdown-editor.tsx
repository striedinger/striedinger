"use client";

import dynamic from "next/dynamic";

export const LazyMarkdownEditor = dynamic(async function loadMarkdownEditor() {
  const toolModule = await import("./markdown-editor");
  return toolModule.MarkdownEditor;
});
