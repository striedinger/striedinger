"use client";

import dynamic from "next/dynamic";

export const LazyGitToolkit = dynamic(async function loadGitToolkit() {
  const toolModule = await import("./git-toolkit");
  return toolModule.GitToolkit;
});
