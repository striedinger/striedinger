"use client";

import dynamic from "next/dynamic";

export const LazyGifMaker = dynamic(async function loadGifMaker() {
  const toolModule = await import("./gif-maker");
  return toolModule.GifMaker;
});
