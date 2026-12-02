"use client";

import dynamic from "next/dynamic";

export const LazyFolderAnalyzer = dynamic(async function loadFolderAnalyzer() {
  const toolModule = await import("./folder-analyzer");
  return toolModule.FolderAnalyzer;
});
