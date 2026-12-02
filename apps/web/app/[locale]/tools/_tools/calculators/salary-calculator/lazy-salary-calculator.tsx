"use client";

import dynamic from "next/dynamic";

export const LazySalaryCalculator = dynamic(async function loadSalaryCalculator() {
  const toolModule = await import("./salary-calculator");
  return toolModule.SalaryCalculator;
});
