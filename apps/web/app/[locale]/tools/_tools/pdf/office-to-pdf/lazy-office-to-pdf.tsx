"use client";

import dynamic from "next/dynamic";

export const LazyOfficeToPdf = dynamic(async function loadOfficeToPdf() {
  const toolModule = await import("./office-to-pdf");
  return toolModule.OfficeToPdf;
});
