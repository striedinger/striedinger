"use client";

import dynamic from "next/dynamic";

export const LazyFileInspector = dynamic(async function loadFileInspector() {
  const toolModule = await import("./file-inspector");
  return toolModule.FileInspector;
});
