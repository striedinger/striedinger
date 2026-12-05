"use client";

import dynamic from "next/dynamic";

export const LazyNumberBaseConverter = dynamic(async function loadNumberBaseConverter() {
  const toolModule = await import("./number-base-converter");
  return toolModule.NumberBaseConverter;
});
