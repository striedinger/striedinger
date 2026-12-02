"use client";

import dynamic from "next/dynamic";

export const LazyImageViewer = dynamic(async function loadImageViewer() {
  const toolModule = await import("./image-viewer");
  return toolModule.ImageViewer;
});
