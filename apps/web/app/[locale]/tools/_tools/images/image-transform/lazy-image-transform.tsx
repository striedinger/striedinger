"use client";

import dynamic from "next/dynamic";

export const LazyImageTransform = dynamic(async function loadImageTransform() {
  const toolModule = await import("./image-transform");
  return toolModule.ImageTransform;
});
