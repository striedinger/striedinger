"use client";

import dynamic from "next/dynamic";

export const LazyCaptionFormatter = dynamic(async function loadCaptionFormatter() {
  const toolModule = await import("./caption-formatter");
  return toolModule.CaptionFormatter;
});
