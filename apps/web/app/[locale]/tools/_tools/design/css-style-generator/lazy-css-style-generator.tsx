"use client";

import dynamic from "next/dynamic";

export const LazyCssStyleGenerator = dynamic(async function loadCssStyleGenerator() {
  const toolModule = await import("./css-style-generator");
  return toolModule.CssStyleGenerator;
});
