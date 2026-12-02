"use client";

import { useEffect, useRef, useState } from "react";

import { drawScaled, getPreviewMaxSide, loadSourceImage } from "./canvas";

export interface SourceImage {
  /** The decoded image at full resolution, upright. */
  bitmap: ImageBitmap;
  name: string;
  /** A copy small enough to redraw on every change, sharp on high-density screens. */
  preview: HTMLCanvasElement;
  /** The preview's size relative to the full-resolution image. */
  previewScale: number;
}

/** Decodes the image a tool edits, keeping a downscaled preview and releasing the old bitmap. */
export function useSourceImage() {
  const [source, setSource] = useState<SourceImage | null>(null);
  const [hasError, setHasError] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const requestRef = useRef(0);

  useEffect(
    function releaseBitmap() {
      return function closeBitmap() {
        source?.bitmap.close();
      };
    },
    [source],
  );

  async function open(file: File) {
    requestRef.current += 1;
    const request = requestRef.current;
    setIsLoading(true);
    setHasError(false);
    try {
      const bitmap = await loadSourceImage(file);
      if (request !== requestRef.current) {
        bitmap.close();
        return;
      }
      const preview = drawScaled(bitmap, getPreviewMaxSide());
      setSource({ bitmap, name: file.name, preview, previewScale: preview.width / bitmap.width });
    } catch {
      if (request === requestRef.current) setHasError(true);
    } finally {
      if (request === requestRef.current) setIsLoading(false);
    }
  }

  function clear() {
    requestRef.current += 1;
    setSource(null);
    setHasError(false);
    setIsLoading(false);
  }

  return { clear, hasError, isLoading, open, source };
}
