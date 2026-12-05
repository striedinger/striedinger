"use client";

import dynamic from "next/dynamic";

export const LazyCodeFormatter = dynamic(async function loadCodeFormatter() {
  const toolModule = await import("./code-formatter");
  return toolModule.CodeFormatter;
});
