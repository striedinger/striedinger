"use client";

import dynamic from "next/dynamic";

export const LazyRemoveMetadata = dynamic(async function loadRemoveMetadata() {
  const toolModule = await import("./remove-metadata");
  return toolModule.RemoveMetadata;
});
