"use client";

import dynamic from "next/dynamic";

export const LazyFindReplace = dynamic(async function loadFindReplace() {
  const toolModule = await import("./find-replace");
  return toolModule.FindReplace;
});
