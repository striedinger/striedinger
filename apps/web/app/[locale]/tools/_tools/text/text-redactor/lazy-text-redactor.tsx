"use client";

import dynamic from "next/dynamic";

export const LazyTextRedactor = dynamic(async function loadTextRedactor() {
  const toolModule = await import("./text-redactor");
  return toolModule.TextRedactor;
});
