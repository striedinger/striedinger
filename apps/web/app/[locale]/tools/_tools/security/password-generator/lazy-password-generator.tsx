"use client";

import dynamic from "next/dynamic";

export const LazyPasswordGenerator = dynamic(async function loadPasswordGenerator() {
  const toolModule = await import("./password-generator");
  return toolModule.PasswordGenerator;
});
