"use client";

import dynamic from "next/dynamic";

export const LazySocialImageResizer = dynamic(async function loadSocialImageResizer() {
  const toolModule = await import("./social-image-resizer");
  return toolModule.SocialImageResizer;
});
