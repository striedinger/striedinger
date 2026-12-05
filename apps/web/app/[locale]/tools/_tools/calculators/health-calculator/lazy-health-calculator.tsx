"use client";

import dynamic from "next/dynamic";

export const LazyHealthCalculator = dynamic(async function loadHealthCalculator() {
  const toolModule = await import("./health-calculator");
  return toolModule.HealthCalculator;
});
