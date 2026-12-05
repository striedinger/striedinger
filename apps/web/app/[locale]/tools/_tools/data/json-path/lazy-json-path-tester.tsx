"use client";

import dynamic from "next/dynamic";

export const LazyJsonPathTester = dynamic(async function loadJsonPathTester() {
  const toolModule = await import("./json-path-tester");
  return toolModule.JsonPathTester;
});
