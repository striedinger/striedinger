"use client";

import dynamic from "next/dynamic";

export const LazyCsvChart = dynamic(async function loadCsvChart() {
  const toolModule = await import("./csv-chart");
  return toolModule.CsvChart;
});
