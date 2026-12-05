"use client";

import dynamic from "next/dynamic";

export const LazyContrastChecker = dynamic(async function loadContrastChecker() {
  const toolModule = await import("./contrast-checker");
  return toolModule.ContrastChecker;
});
