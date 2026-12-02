"use client";

import dynamic from "next/dynamic";

export const LazyCostCalculator = dynamic(async function loadCostCalculator() {
  const toolModule = await import("./cost-calculator");
  return toolModule.CostCalculator;
});
