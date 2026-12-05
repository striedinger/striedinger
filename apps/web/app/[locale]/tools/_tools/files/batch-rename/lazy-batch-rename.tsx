"use client";

import dynamic from "next/dynamic";

export const LazyBatchRename = dynamic(async function loadBatchRename() {
  const toolModule = await import("./batch-rename");
  return toolModule.BatchRename;
});
