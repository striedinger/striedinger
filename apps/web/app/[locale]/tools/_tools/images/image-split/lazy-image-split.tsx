"use client";

import dynamic from "next/dynamic";

export const LazyImageSplit = dynamic(async function loadImageSplit() {
  const toolModule = await import("./image-split");
  return toolModule.ImageSplit;
});
