"use client";

import dynamic from "next/dynamic";

export const LazyBackgroundGenerator = dynamic(async function loadBackgroundGenerator() {
  const toolModule = await import("./background-generator");
  return toolModule.BackgroundGenerator;
});
