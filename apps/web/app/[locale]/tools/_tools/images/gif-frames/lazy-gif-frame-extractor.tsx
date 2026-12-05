"use client";

import dynamic from "next/dynamic";

export const LazyGifFrameExtractor = dynamic(async function loadGifFrameExtractor() {
  const toolModule = await import("./gif-frame-extractor");
  return toolModule.GifFrameExtractor;
});
