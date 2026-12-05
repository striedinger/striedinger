"use client";

import dynamic from "next/dynamic";

export const LazyKeyPairGenerator = dynamic(async function loadKeyPairGenerator() {
  const toolModule = await import("./key-pair-generator");
  return toolModule.KeyPairGenerator;
});
