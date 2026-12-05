"use client";

import dynamic from "next/dynamic";

export const LazyUrlToolkit = dynamic(async function loadUrlToolkit() {
  const toolModule = await import("./url-toolkit");
  return toolModule.UrlToolkit;
});
