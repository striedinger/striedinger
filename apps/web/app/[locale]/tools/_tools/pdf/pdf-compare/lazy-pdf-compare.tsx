"use client";

import dynamic from "next/dynamic";

export const LazyPdfCompare = dynamic(async function loadPdfCompare() {
  const toolModule = await import("./pdf-compare");
  return toolModule.PdfCompare;
});
