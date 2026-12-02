"use client";

import dynamic from "next/dynamic";

export const LazyHashGenerator = dynamic(async function loadHashGenerator() {
  const toolModule = await import("./hash-generator");
  return toolModule.HashGenerator;
});
