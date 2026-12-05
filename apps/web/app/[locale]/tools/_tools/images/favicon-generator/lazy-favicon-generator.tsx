"use client";

import dynamic from "next/dynamic";

export const LazyFaviconGenerator = dynamic(async function loadFaviconGenerator() {
  const toolModule = await import("./favicon-generator");
  return toolModule.FaviconGenerator;
});
