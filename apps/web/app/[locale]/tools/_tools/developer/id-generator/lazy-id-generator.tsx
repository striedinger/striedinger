"use client";

import dynamic from "next/dynamic";

export const LazyIdGenerator = dynamic(async function loadIdGenerator() {
  const toolModule = await import("./id-generator");
  return toolModule.IdGenerator;
});
