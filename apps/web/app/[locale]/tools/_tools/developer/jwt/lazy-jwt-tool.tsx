"use client";

import dynamic from "next/dynamic";

export const LazyJwtTool = dynamic(async function loadJwtTool() {
  const toolModule = await import("./jwt-tool");
  return toolModule.JwtTool;
});
