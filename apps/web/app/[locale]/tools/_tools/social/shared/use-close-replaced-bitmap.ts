"use client";

import { useEffect, useRef } from "react";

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
