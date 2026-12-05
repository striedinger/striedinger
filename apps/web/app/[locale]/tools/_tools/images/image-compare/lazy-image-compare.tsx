"use client";

import dynamic from "next/dynamic";

export const LazyImageCompare = dynamic(async function loadImageCompare() {
  const toolModule = await import("./image-compare");
  return toolModule.ImageCompare;
});
