"use client";

import dynamic from "next/dynamic";

export const LazyImageCombine = dynamic(async function loadImageCombine() {
  const toolModule = await import("./image-combine");
  return toolModule.ImageCombine;
});
