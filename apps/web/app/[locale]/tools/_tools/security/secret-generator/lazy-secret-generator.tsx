"use client";

import dynamic from "next/dynamic";

export const LazySecretGenerator = dynamic(async function loadSecretGenerator() {
  const toolModule = await import("./secret-generator");
  return toolModule.SecretGenerator;
});
