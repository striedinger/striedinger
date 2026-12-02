"use client";

import dynamic from "next/dynamic";

export const LazyTextCleaner = dynamic(async function loadTextCleaner() {
  const toolModule = await import("./text-cleaner");
  return toolModule.TextCleaner;
});
