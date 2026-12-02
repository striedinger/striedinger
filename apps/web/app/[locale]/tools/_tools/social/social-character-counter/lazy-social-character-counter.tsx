"use client";

import dynamic from "next/dynamic";

export const LazySocialCharacterCounter = dynamic(async function loadSocialCharacterCounter() {
  const toolModule = await import("./social-character-counter");
  return toolModule.SocialCharacterCounter;
});
