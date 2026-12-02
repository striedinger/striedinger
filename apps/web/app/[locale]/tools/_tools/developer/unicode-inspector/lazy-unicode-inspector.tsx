"use client";

import dynamic from "next/dynamic";

export const LazyUnicodeInspector = dynamic(async function loadUnicodeInspector() {
  const toolModule = await import("./unicode-inspector");
  return toolModule.UnicodeInspector;
});
