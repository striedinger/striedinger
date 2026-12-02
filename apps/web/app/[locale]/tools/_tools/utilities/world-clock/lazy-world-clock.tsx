"use client";

import dynamic from "next/dynamic";

export const LazyWorldClock = dynamic(async function loadWorldClock() {
  const toolModule = await import("./world-clock");
  return toolModule.WorldClock;
});
