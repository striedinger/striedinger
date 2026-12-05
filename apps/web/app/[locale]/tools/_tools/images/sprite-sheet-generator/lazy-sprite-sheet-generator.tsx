"use client";

import dynamic from "next/dynamic";

export const LazySpriteSheetGenerator = dynamic(async function loadSpriteSheetGenerator() {
  const toolModule = await import("./sprite-sheet-generator");
  return toolModule.SpriteSheetGenerator;
});
