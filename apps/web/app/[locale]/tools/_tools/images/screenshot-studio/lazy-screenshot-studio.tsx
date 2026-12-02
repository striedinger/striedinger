"use client";

import dynamic from "next/dynamic";

export const LazyScreenshotStudio = dynamic(async function loadScreenshotStudio() {
  const toolModule = await import("./screenshot-studio");
  return toolModule.ScreenshotStudio;
});
