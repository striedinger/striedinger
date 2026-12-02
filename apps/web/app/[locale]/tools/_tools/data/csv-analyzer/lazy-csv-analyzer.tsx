"use client";

import dynamic from "next/dynamic";

export const LazyCsvAnalyzer = dynamic(async function loadCsvAnalyzer() {
  const toolModule = await import("./csv-analyzer");
  return toolModule.CsvAnalyzer;
});
