"use client";

import dynamic from "next/dynamic";

export const LazyLoremIpsum = dynamic(async function loadLoremIpsum() {
  const toolModule = await import("./lorem-ipsum");
  return toolModule.LoremIpsum;
});
