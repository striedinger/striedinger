"use client";

import dynamic from "next/dynamic";

export const LazyEncrypt = dynamic(async function loadEncrypt() {
  const toolModule = await import("./encrypt");
  return toolModule.Encrypt;
});
