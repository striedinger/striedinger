"use client";

import dynamic from "next/dynamic";

export const LazyRandomizer = dynamic(async function loadRandomizer() {
  const toolModule = await import("./randomizer");
  return toolModule.Randomizer;
});
