"use client";

import dynamic from "next/dynamic";

export const LazyPdfFlatten = dynamic(async function loadPdfFlatten() {
  const toolModule = await import("./pdf-flatten");
  return toolModule.PdfFlatten;
});
