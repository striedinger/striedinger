"use client";

import dynamic from "next/dynamic";

export const LazyChmodCalculator = dynamic(async function loadChmodCalculator() {
  const toolModule = await import("./chmod-calculator");
  return toolModule.ChmodCalculator;
});
