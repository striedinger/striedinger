"use client";

import dynamic from "next/dynamic";

export const LazyNoiseGenerator = dynamic(async function loadNoiseGenerator() {
  const toolModule = await import("./noise-generator");
  return toolModule.NoiseGenerator;
});
