"use client";

import dynamic from "next/dynamic";

export const LazyCodePlayground = dynamic(async function loadCodePlayground() {
  const toolModule = await import("./code-playground");
  return toolModule.CodePlayground;
});
