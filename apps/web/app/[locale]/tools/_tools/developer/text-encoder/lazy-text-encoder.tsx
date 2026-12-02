"use client";

import dynamic from "next/dynamic";

export const LazyTextEncoderTool = dynamic(async function loadTextEncoderTool() {
  const toolModule = await import("./text-encoder");
  return toolModule.TextEncoderTool;
});
