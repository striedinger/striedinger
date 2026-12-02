"use client";

import dynamic from "next/dynamic";

export const LazyImageMetadataViewer = dynamic(async function loadImageMetadataViewer() {
  const toolModule = await import("./image-metadata-viewer");
  return toolModule.ImageMetadataViewer;
});
