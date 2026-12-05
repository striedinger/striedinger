"use client";

import dynamic from "next/dynamic";

export const LazyWhitespaceVisualizer = dynamic(async function loadWhitespaceVisualizer() {
  const toolModule = await import("./whitespace-visualizer");
  return toolModule.WhitespaceVisualizer;
});
