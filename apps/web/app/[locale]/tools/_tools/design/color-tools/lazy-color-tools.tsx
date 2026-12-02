"use client";

import dynamic from "next/dynamic";

export const LazyColorTools = dynamic(async function loadColorTools() {
  const toolModule = await import("./color-tools");
  return toolModule.ColorTools;
});
