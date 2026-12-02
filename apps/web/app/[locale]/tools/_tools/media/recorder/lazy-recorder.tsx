"use client";

import dynamic from "next/dynamic";

export const LazyRecorder = dynamic(async function loadRecorder() {
  const toolModule = await import("./recorder");
  return toolModule.Recorder;
});
