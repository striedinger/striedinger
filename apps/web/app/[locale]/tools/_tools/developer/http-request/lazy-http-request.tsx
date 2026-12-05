"use client";

import dynamic from "next/dynamic";

export const LazyHttpRequest = dynamic(async function loadHttpRequest() {
  const toolModule = await import("./http-request");
  return toolModule.HttpRequest;
});
