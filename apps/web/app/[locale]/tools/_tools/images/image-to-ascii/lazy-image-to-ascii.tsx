"use client";

import dynamic from "next/dynamic";

export const LazyImageToAscii = dynamic(async function loadImageToAscii() {
  const toolModule = await import("./image-to-ascii");
  return toolModule.ImageToAscii;
});
