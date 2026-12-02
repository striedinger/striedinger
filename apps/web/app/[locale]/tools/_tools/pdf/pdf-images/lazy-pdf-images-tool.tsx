"use client";

import dynamic from "next/dynamic";

export const LazyPdfImagesTool = dynamic(async function loadPdfImagesTool() {
  const toolModule = await import("./pdf-images-tool");
  return toolModule.PdfImagesTool;
});
