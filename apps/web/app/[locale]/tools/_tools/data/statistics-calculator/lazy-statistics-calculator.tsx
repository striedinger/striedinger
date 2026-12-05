"use client";

import dynamic from "next/dynamic";

export const LazyStatisticsCalculator = dynamic(async function loadStatisticsCalculator() {
  const toolModule = await import("./statistics-calculator");
  return toolModule.StatisticsCalculator;
});
