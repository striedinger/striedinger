"use client";

import dynamic from "next/dynamic";

export const LazyCronHelper = dynamic(async function loadCronHelper() {
  const toolModule = await import("./cron-helper");
  return toolModule.CronHelper;
});
