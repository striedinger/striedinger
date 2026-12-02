"use client";

import dynamic from "next/dynamic";

export const LazyMockDataGenerator = dynamic(async function loadMockDataGenerator() {
  const toolModule = await import("./mock-data-generator");
  return toolModule.MockDataGenerator;
});
