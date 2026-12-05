"use client";

import dynamic from "next/dynamic";

export const LazyImageResize = dynamic(async function loadImageResize() {
  const toolModule = await import("./image-resize");
  return toolModule.ImageResize;
});
