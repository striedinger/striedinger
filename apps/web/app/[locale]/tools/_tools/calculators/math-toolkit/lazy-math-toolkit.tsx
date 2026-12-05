"use client";

import dynamic from "next/dynamic";

export const LazyMathToolkit = dynamic(async function loadMathToolkit() {
  const toolModule = await import("./math-toolkit");
  return toolModule.MathToolkit;
});
