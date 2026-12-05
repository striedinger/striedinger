"use client";

import dynamic from "next/dynamic";

export const LazyAudioEditor = dynamic(async function loadAudioEditor() {
  const toolModule = await import("./audio-editor");
  return toolModule.AudioEditor;
});
