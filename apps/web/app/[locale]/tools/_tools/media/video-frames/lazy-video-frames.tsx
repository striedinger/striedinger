"use client";

import dynamic from "next/dynamic";

export const LazyVideoFrames = dynamic(async function loadVideoFrames() {
  const toolModule = await import("./video-frames");
  return toolModule.VideoFrames;
});
