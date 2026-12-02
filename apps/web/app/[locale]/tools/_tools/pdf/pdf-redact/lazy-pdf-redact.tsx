"use client";

import dynamic from "next/dynamic";

export const LazyPdfRedact = dynamic(async function loadPdfRedact() {
  const toolModule = await import("./pdf-redact");
  return toolModule.PdfRedact;
});
