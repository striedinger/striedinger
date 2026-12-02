"use client";

import dynamic from "next/dynamic";

export const LazyVideoConverter = dynamic(async function loadVideoConverter() {
  const toolModule = await import("./video-converter");
  return toolModule.VideoConverter;
});
