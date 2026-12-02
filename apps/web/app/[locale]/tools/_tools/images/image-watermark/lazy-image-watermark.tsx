"use client";

import dynamic from "next/dynamic";

export const LazyImageWatermark = dynamic(async function loadImageWatermark() {
  const toolModule = await import("./image-watermark");
  return toolModule.ImageWatermark;
});
