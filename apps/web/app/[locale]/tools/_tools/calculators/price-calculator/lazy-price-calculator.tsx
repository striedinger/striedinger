"use client";

import dynamic from "next/dynamic";

export const LazyPriceCalculator = dynamic(async function loadPriceCalculator() {
  const toolModule = await import("./price-calculator");
  return toolModule.PriceCalculator;
});
