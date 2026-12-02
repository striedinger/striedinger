"use client";

import dynamic from "next/dynamic";

export const LazyQrScanner = dynamic(async function loadQrScanner() {
  const toolModule = await import("./qr-scanner");
  return toolModule.QrScanner;
});
