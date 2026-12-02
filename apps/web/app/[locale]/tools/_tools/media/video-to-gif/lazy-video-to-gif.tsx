"use client";

import dynamic from "next/dynamic";

export const LazyVideoToGif = dynamic(async function loadVideoToGif() {
  const toolModule = await import("./video-to-gif");
  return toolModule.VideoToGif;
});
