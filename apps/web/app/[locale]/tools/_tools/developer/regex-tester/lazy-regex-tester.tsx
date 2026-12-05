"use client";

import dynamic from "next/dynamic";

export const LazyRegexTester = dynamic(async function loadRegexTester() {
  const toolModule = await import("./regex-tester");
  return toolModule.RegexTester;
});
