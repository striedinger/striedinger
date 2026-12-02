"use client";

import dynamic from "next/dynamic";

export const LazyDpiCalculator = dynamic(async function loadDpiCalculator() {
  const toolModule = await import("./dpi-calculator");
  return toolModule.DpiCalculator;
});
