"use client";

import dynamic from "next/dynamic";

export const LazyAudioJoiner = dynamic(async function loadAudioJoiner() {
  const toolModule = await import("./audio-joiner");
  return toolModule.AudioJoiner;
});
