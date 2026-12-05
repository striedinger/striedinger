"use client";

import dynamic from "next/dynamic";

export const LazyPdfStamp = dynamic(async function loadPdfStamp() {
  const toolModule = await import("./pdf-stamp");
  return toolModule.PdfStamp;
});
