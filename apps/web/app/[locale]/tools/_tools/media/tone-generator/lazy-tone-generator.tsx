"use client";

import dynamic from "next/dynamic";

export const LazyToneGenerator = dynamic(async function loadToneGenerator() {
  const toolModule = await import("./tone-generator");
  return toolModule.ToneGenerator;
});
