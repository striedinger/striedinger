"use client";

import dynamic from "next/dynamic";

export const LazyCodeToImage = dynamic(async function loadCodeToImage() {
  const toolModule = await import("./code-to-image");
  return toolModule.CodeToImage;
});
