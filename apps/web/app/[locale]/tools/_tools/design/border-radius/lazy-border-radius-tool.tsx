"use client";

import dynamic from "next/dynamic";

export const LazyBorderRadiusTool = dynamic(async function loadBorderRadiusTool() {
  const toolModule = await import("./border-radius-tool");
  return toolModule.BorderRadiusTool;
});
