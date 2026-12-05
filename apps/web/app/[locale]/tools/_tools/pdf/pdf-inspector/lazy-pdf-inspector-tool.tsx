"use client";

import dynamic from "next/dynamic";

export const LazyPdfInspectorTool = dynamic(async function loadPdfInspectorTool() {
  const toolModule = await import("./pdf-inspector-tool");
  return toolModule.PdfInspectorTool;
});
