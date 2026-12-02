"use client";

import dynamic from "next/dynamic";

export const LazyCaseConverter = dynamic(async function loadCaseConverter() {
  const toolModule = await import("./case-converter");
  return toolModule.CaseConverter;
});
