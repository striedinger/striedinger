"use client";

import dynamic from "next/dynamic";

export const LazyPdfViewerTool = dynamic(async function loadPdfViewerTool() {
  const toolModule = await import("./pdf-viewer-tool");
  return toolModule.PdfViewerTool;
});
