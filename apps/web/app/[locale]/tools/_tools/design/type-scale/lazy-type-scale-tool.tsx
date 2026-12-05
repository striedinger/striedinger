"use client";

import dynamic from "next/dynamic";

export const LazyTypeScaleTool = dynamic(async function loadTypeScaleTool() {
  const toolModule = await import("./type-scale-tool");
  return toolModule.TypeScaleTool;
});
