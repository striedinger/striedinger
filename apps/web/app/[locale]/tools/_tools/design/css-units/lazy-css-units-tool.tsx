"use client";

import dynamic from "next/dynamic";

export const LazyCssUnitsTool = dynamic(async function loadCssUnitsTool() {
  const toolModule = await import("./css-units-tool");
  return toolModule.CssUnitsTool;
});
