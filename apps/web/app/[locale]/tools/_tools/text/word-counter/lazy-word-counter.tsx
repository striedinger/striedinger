"use client";

import dynamic from "next/dynamic";

export const LazyWordCounter = dynamic(async function loadWordCounter() {
  const toolModule = await import("./word-counter");
  return toolModule.WordCounter;
});
