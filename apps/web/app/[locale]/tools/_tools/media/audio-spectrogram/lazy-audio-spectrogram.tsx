"use client";

import dynamic from "next/dynamic";

export const LazyAudioSpectrogram = dynamic(async function loadAudioSpectrogram() {
  const toolModule = await import("./audio-spectrogram");
  return toolModule.AudioSpectrogram;
});
