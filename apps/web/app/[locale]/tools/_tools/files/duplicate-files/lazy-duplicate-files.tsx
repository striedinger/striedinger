"use client";

import dynamic from "next/dynamic";

export const LazyDuplicateFiles = dynamic(async function loadDuplicateFiles() {
  const toolModule = await import("./duplicate-files");
  return toolModule.DuplicateFiles;
});
