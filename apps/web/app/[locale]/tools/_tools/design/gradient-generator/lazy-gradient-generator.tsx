"use client";

import dynamic from "next/dynamic";

export const LazyGradientGenerator = dynamic(async function loadGradientGenerator() {
  const toolModule = await import("./gradient-generator");
  return toolModule.GradientGenerator;
});
