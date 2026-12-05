"use client";

import dynamic from "next/dynamic";

export const LazyImageText = dynamic(async function loadImageText() {
  const toolModule = await import("./image-text");
  return toolModule.ImageText;
});
