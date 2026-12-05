"use client";

import dynamic from "next/dynamic";

export const LazyInvestmentCalculator = dynamic(async function loadInvestmentCalculator() {
  const toolModule = await import("./investment-calculator");
  return toolModule.InvestmentCalculator;
});
