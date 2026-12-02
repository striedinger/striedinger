"use client";

import dynamic from "next/dynamic";

export const LazyBarcodeGenerator = dynamic(async function loadBarcodeGenerator() {
  const toolModule = await import("./barcode-generator");
  return toolModule.BarcodeGenerator;
});
