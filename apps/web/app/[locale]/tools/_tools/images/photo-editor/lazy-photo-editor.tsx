"use client";

import dynamic from "next/dynamic";

export const LazyPhotoEditor = dynamic(async function loadPhotoEditor() {
  const toolModule = await import("./photo-editor");
  return toolModule.PhotoEditor;
});
