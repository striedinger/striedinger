"use client";

import dynamic from "next/dynamic";

export const LazyNumberConverter = dynamic(async function loadNumberConverter() {
  const toolModule = await import("./number-converter");
  return toolModule.NumberConverter;
});
