"use client";

import dynamic from "next/dynamic";

export const LazyImageEffects = dynamic(async function loadImageEffects() {
  const toolModule = await import("./image-effects");
  return toolModule.ImageEffects;
});
