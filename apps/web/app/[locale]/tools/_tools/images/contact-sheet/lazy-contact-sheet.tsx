"use client";

import dynamic from "next/dynamic";

export const LazyContactSheet = dynamic(async function loadContactSheet() {
  const toolModule = await import("./contact-sheet");
  return toolModule.ContactSheet;
});
