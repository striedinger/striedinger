"use client";

import dynamic from "next/dynamic";

export const LazyFontPairingTool = dynamic(async function loadFontPairingTool() {
  const toolModule = await import("./font-pairing-tool");
  return toolModule.FontPairingTool;
});
