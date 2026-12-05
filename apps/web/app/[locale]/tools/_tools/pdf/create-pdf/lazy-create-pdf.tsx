"use client";

import dynamic from "next/dynamic";

export const LazyCreatePdf = dynamic(async function loadCreatePdf() {
  const toolModule = await import("./create-pdf");
  return toolModule.CreatePdf;
});
