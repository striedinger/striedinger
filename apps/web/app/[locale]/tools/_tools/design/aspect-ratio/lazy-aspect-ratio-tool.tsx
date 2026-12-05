"use client";

import dynamic from "next/dynamic";

export const LazyAspectRatioTool = dynamic(async function loadAspectRatioTool() {
  const toolModule = await import("./aspect-ratio-tool");
  return toolModule.AspectRatioTool;
});
