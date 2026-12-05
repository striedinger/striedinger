"use client";

import dynamic from "next/dynamic";

export const LazyPdfImposition = dynamic(async function loadPdfImposition() {
  const toolModule = await import("./pdf-imposition");
  return toolModule.PdfImposition;
});
