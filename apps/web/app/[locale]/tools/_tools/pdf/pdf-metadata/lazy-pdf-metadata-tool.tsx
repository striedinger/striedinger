"use client";

import dynamic from "next/dynamic";

export const LazyPdfMetadataTool = dynamic(async function loadPdfMetadataTool() {
  const toolModule = await import("./pdf-metadata-tool");
  return toolModule.PdfMetadataTool;
});
