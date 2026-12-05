"use client";

import dynamic from "next/dynamic";

export const LazySemverCalculator = dynamic(async function loadSemverCalculator() {
  const toolModule = await import("./semver-calculator");
  return toolModule.SemverCalculator;
});
