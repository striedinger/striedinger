"use client";

import dynamic from "next/dynamic";

export const LazyTextExtractor = dynamic(async function loadTextExtractor() {
  const toolModule = await import("./text-extractor");
  return toolModule.TextExtractor;
});
