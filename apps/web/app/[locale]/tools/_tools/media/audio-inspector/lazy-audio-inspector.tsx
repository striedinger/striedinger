"use client";

import dynamic from "next/dynamic";

export const LazyAudioInspector = dynamic(async function loadAudioInspector() {
  const toolModule = await import("./audio-inspector");
  return toolModule.AudioInspector;
});
