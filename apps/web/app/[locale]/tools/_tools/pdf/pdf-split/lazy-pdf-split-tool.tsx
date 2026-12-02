"use client";

import dynamic from "next/dynamic";

export const LazyPdfSplitTool = dynamic(async function loadPdfSplitTool() {
  const toolModule = await import("./pdf-split-tool");
  return toolModule.PdfSplitTool;
});
