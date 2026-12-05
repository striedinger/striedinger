"use client";

import dynamic from "next/dynamic";

export const LazyDevReference = dynamic(async function loadDevReference() {
  const toolModule = await import("./dev-reference");
  return toolModule.DevReference;
});
