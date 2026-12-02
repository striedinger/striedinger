"use client";

import dynamic from "next/dynamic";

export const LazyImageBorder = dynamic(async function loadImageBorder() {
  const toolModule = await import("./image-border");
  return toolModule.ImageBorder;
});
