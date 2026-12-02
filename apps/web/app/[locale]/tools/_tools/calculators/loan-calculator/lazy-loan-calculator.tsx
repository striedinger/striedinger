"use client";

import dynamic from "next/dynamic";

export const LazyLoanCalculator = dynamic(async function loadLoanCalculator() {
  const toolModule = await import("./loan-calculator");
  return toolModule.LoanCalculator;
});
