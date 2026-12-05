"use client";

import dynamic from "next/dynamic";

export const LazyCsvStudio = dynamic(async function loadCsvStudio() {
  const toolModule = await import("./csv-studio");
  return toolModule.CsvStudio;
});
