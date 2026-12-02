"use client";

import dynamic from "next/dynamic";

export const LazyPdfPageSize = dynamic(async function loadPdfPageSize() {
  const toolModule = await import("./pdf-page-size");
  return toolModule.PdfPageSize;
});
