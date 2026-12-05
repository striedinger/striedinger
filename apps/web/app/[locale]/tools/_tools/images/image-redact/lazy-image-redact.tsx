"use client";

import dynamic from "next/dynamic";

export const LazyImageRedact = dynamic(async function loadImageRedact() {
  const toolModule = await import("./image-redact");
  return toolModule.ImageRedact;
});
