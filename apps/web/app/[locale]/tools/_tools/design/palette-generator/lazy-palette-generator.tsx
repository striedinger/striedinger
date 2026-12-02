"use client";

import dynamic from "next/dynamic";

export const LazyPaletteGenerator = dynamic(async function loadPaletteGenerator() {
  const toolModule = await import("./palette-generator");
  return toolModule.PaletteGenerator;
});
