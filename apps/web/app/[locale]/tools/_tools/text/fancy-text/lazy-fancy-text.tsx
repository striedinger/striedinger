"use client";

import dynamic from "next/dynamic";

export const LazyFancyText = dynamic(async function loadFancyText() {
  const toolModule = await import("./fancy-text");
  return toolModule.FancyText;
});
