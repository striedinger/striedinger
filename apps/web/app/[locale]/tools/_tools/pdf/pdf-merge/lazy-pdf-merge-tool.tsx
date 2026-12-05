"use client";

import dynamic from "next/dynamic";

export const LazyPdfMergeTool = dynamic(async function loadPdfMergeTool() {
  const toolModule = await import("./pdf-merge-tool");
  return toolModule.PdfMergeTool;
});
