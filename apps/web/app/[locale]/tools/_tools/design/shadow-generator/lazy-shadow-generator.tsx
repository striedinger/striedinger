"use client";

import dynamic from "next/dynamic";

export const LazyShadowGenerator = dynamic(async function loadShadowGenerator() {
  const toolModule = await import("./shadow-generator");
  return toolModule.ShadowGenerator;
});
