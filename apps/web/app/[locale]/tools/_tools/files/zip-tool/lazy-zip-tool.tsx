"use client";

import dynamic from "next/dynamic";

export const LazyZipTool = dynamic(async function loadZipTool() {
  const toolModule = await import("./zip-tool");
  return toolModule.ZipTool;
});
