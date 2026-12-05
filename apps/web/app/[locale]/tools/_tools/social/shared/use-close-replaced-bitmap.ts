"use client";

import { useEffect, useRef } from "react";

/**
 * Closes a bitmap once another one, or none, replaces it on screen. The bitmap on screen is left
 * to garbage collection, because Next.js keeps a page the user leaves mounted but hidden and
 * shows the same state again when they return.
 */
export function useCloseReplacedBitmap(bitmap: ImageBitmap | null) {
  const shownBitmapRef = useRef<ImageBitmap | null>(null);

  useEffect(
    function closeReplacedBitmap() {
      if (shownBitmapRef.current !== bitmap) shownBitmapRef.current?.close();
      shownBitmapRef.current = bitmap;
    },
    [bitmap],
  );
}
