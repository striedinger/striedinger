"use client";

import dynamic from "next/dynamic";

export const LazyPdfOrganizeTool = dynamic(async function loadPdfOrganizeTool() {
  const toolModule = await import("./pdf-organize-tool");
  return toolModule.PdfOrganizeTool;
});
