"use client";

import dynamic from "next/dynamic";

export const LazyTimeCalculator = dynamic(async function loadTimeCalculator() {
  const toolModule = await import("./time-calculator");
  return toolModule.TimeCalculator;
});
