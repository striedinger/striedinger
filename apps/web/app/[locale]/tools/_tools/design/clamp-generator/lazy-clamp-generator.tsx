"use client";

import dynamic from "next/dynamic";

export const LazyClampGenerator = dynamic(async function loadClampGenerator() {
  const toolModule = await import("./clamp-generator");
  return toolModule.ClampGenerator;
});
