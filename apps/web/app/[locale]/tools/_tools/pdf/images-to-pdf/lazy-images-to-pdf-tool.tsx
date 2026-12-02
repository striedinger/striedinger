"use client";

import dynamic from "next/dynamic";

export const LazyImagesToPdfTool = dynamic(async function loadImagesToPdfTool() {
  const toolModule = await import("./images-to-pdf-tool");
  return toolModule.ImagesToPdfTool;
});
