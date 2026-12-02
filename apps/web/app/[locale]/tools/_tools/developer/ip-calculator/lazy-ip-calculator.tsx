"use client";

import dynamic from "next/dynamic";

export const LazyIpCalculator = dynamic(async function loadIpCalculator() {
  const toolModule = await import("./ip-calculator");
  return toolModule.IpCalculator;
});
