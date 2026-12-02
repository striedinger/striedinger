"use client";

import dynamic from "next/dynamic";

export const LazyJsonTransform = dynamic(async function loadJsonTransform() {
  const toolModule = await import("./json-transform");
  return toolModule.JsonTransform;
});
