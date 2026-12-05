"use client";

import dynamic from "next/dynamic";

export const LazyTipCalculator = dynamic(async function loadTipCalculator() {
  const toolModule = await import("./tip-calculator");
  return toolModule.TipCalculator;
});
