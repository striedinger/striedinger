"use client";

import dynamic from "next/dynamic";

export const LazyPlaceholderImage = dynamic(async function loadPlaceholderImage() {
  const toolModule = await import("./placeholder-image");
  return toolModule.PlaceholderImage;
});
