"use client";

import dynamic from "next/dynamic";

export const LazyDateCalculator = dynamic(async function loadDateCalculator() {
  const toolModule = await import("./date-calculator");
  return toolModule.DateCalculator;
});
