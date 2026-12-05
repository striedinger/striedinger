"use client";

import dynamic from "next/dynamic";

export const LazyScientificCalculator = dynamic(async function loadScientificCalculator() {
  const toolModule = await import("./scientific-calculator");
  return toolModule.ScientificCalculator;
});
