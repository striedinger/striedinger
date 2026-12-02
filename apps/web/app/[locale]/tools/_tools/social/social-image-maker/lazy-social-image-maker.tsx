"use client";

import dynamic from "next/dynamic";

export const LazySocialImageMaker = dynamic(async function loadSocialImageMaker() {
  const toolModule = await import("./social-image-maker");
  return toolModule.SocialImageMaker;
});
