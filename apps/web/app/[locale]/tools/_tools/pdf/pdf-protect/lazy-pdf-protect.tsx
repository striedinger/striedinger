"use client";

import dynamic from "next/dynamic";

export const LazyPdfProtect = dynamic(async function loadPdfProtect() {
  const toolModule = await import("./pdf-protect");
  return toolModule.PdfProtect;
});
