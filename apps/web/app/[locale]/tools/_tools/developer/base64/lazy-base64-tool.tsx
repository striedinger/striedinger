"use client";

import dynamic from "next/dynamic";

export const LazyBase64Tool = dynamic(async function loadBase64Tool() {
  const toolModule = await import("./base64-tool");
  return toolModule.Base64Tool;
});
