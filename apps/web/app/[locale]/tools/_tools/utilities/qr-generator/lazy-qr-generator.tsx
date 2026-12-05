"use client";

import dynamic from "next/dynamic";

export const LazyQrGenerator = dynamic(async function loadQrGenerator() {
  const toolModule = await import("./qr-generator");
  return toolModule.QrGenerator;
});
