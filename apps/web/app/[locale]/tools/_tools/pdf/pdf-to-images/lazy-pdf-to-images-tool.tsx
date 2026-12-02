"use client";

import dynamic from "next/dynamic";

export const LazyPdfToImagesTool = dynamic(async function loadPdfToImagesTool() {
  const toolModule = await import("./pdf-to-images-tool");
  return toolModule.PdfToImagesTool;
});
