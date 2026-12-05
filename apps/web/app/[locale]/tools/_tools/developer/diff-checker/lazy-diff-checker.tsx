"use client";

import dynamic from "next/dynamic";

export const LazyDiffChecker = dynamic(async function loadDiffChecker() {
  const toolModule = await import("./diff-checker");
  return toolModule.DiffChecker;
});
