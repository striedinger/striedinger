"use client";

import dynamic from "next/dynamic";

export const LazyJsonToTypeScript = dynamic(async function loadJsonToTypeScript() {
  const toolModule = await import("./json-to-typescript");
  return toolModule.JsonToTypeScript;
});
