"use client";

import dynamic from "next/dynamic";

export const LazyPercentageCalculator = dynamic(async function loadPercentageCalculator() {
  const toolModule = await import("./percentage-calculator");
  return toolModule.PercentageCalculator;
});
