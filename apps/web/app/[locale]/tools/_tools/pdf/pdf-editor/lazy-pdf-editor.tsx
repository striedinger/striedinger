"use client";

import dynamic from "next/dynamic";

export const LazyPdfEditor = dynamic(async function loadPdfEditor() {
  const toolModule = await import("./pdf-editor");
  return toolModule.PdfEditor;
});
