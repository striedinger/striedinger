"use client";

import dynamic from "next/dynamic";

export const LazyFontInspector = dynamic(async function loadFontInspector() {
  const toolModule = await import("./font-inspector");
  return toolModule.FontInspector;
});
