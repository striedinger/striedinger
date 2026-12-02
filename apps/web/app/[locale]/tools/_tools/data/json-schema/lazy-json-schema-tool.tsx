"use client";

import dynamic from "next/dynamic";

export const LazyJsonSchemaTool = dynamic(async function loadJsonSchemaTool() {
  const toolModule = await import("./json-schema-tool");
  return toolModule.JsonSchemaTool;
});
