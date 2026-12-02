"use client";

import dynamic from "next/dynamic";

export const LazyJsonDiff = dynamic(async function loadJsonDiff() {
  const toolModule = await import("./json-diff");
  return toolModule.JsonDiff;
});
