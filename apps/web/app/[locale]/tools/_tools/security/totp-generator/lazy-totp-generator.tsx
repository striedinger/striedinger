"use client";

import dynamic from "next/dynamic";

export const LazyTotpGenerator = dynamic(async function loadTotpGenerator() {
  const toolModule = await import("./totp-generator");
  return toolModule.TotpGenerator;
});
