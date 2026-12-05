"use client";

import dynamic from "next/dynamic";

export const LazyThreadSplitter = dynamic(async function loadThreadSplitter() {
  const toolModule = await import("./thread-splitter");
  return toolModule.ThreadSplitter;
});
