"use client";

import dynamic from "next/dynamic";

export const LazyMarkdownToolkit = dynamic(async function loadMarkdownToolkit() {
  const toolModule = await import("./markdown-toolkit");
  return toolModule.MarkdownToolkit;
});
