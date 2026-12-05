"use client";

import dynamic from "next/dynamic";

export const LazyColorBlindnessSimulator = dynamic(async function loadColorBlindnessSimulator() {
  const toolModule = await import("./color-blindness-simulator");
  return toolModule.ColorBlindnessSimulator;
});
