"use client";

import dynamic from "next/dynamic";

export const LazyColorExtractor = dynamic(async function loadColorExtractor() {
  const toolModule = await import("./color-extractor");
  return toolModule.ColorExtractor;
});
