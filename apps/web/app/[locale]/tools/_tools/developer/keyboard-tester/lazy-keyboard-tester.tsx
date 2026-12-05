"use client";

import dynamic from "next/dynamic";

export const LazyKeyboardTester = dynamic(async function loadKeyboardTester() {
  const toolModule = await import("./keyboard-tester");
  return toolModule.KeyboardTester;
});
