"use client";

import dynamic from "next/dynamic";

export const LazyUserAgentParser = dynamic(async function loadUserAgentParser() {
  const toolModule = await import("./user-agent-parser");
  return toolModule.UserAgentParser;
});
