"use client";

import dynamic from "next/dynamic";

export const LazyDataConverter = dynamic(async function loadDataConverter() {
  const toolModule = await import("./data-converter");
  return toolModule.DataConverter;
});
