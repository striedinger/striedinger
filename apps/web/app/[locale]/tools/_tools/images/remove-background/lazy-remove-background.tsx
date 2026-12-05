"use client";

import dynamic from "next/dynamic";

export const LazyRemoveBackground = dynamic(async function loadRemoveBackground() {
  const toolModule = await import("./remove-background");
  return toolModule.RemoveBackground;
});
