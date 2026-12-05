"use client";

import dynamic from "next/dynamic";

export const LazyTimers = dynamic(async function loadTimers() {
  const toolModule = await import("./timers");
  return toolModule.Timers;
});
