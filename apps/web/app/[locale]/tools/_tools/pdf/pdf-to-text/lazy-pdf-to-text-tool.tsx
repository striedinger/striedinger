"use client";

import dynamic from "next/dynamic";

export const LazyPdfToTextTool = dynamic(async function loadPdfToTextTool() {
  const toolModule = await import("./pdf-to-text-tool");
  return toolModule.PdfToTextTool;
});
