"use client";

import dynamic from "next/dynamic";

export const LazyMetronome = dynamic(async function loadMetronome() {
  const toolModule = await import("./metronome");
  return toolModule.Metronome;
});
