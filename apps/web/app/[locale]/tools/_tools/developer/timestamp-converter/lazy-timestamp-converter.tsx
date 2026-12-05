"use client";

import dynamic from "next/dynamic";

export const LazyTimestampConverter = dynamic(async function loadTimestampConverter() {
  const toolModule = await import("./timestamp-converter");
  return toolModule.TimestampConverter;
});
