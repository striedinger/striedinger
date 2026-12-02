"use client";

import { useEffect, useRef, useState } from "react";

import { loadImageBitmap } from "../../../../../../lib/tools/images";
import { isImageFile } from "./is-image-file";

/** A decoded image the user added, with an object URL for thumbnails. */
export interface CollectedImage {
  /** Kept only when the tool asked for it: the full image, or a copy no larger than `bitmapMaxSide`. */
  bitmap: ImageBitmap | null;
  file: File;
  height: number;
  id: string;
  url: string;
  width: number;
}

interface ImageCollectionOptions {
  /** Keep a decoded bitmap per image, scaled down so its longest side is at most this; `Infinity` keeps full size. */
  bitmapMaxSide?: number;
  maxFiles: number;
}

/** Why some files were not added in the last batch. */
export interface ImageCollectionNotice {
  rejected: number;
  skippedOverLimit: number;
}

async function decodeImage(file: File, bitmapMaxSide: number | undefined) {
  const bitmap = await loadImageBitmap(file);
  const { width, height } = bitmap;
  if (bitmapMaxSide === undefined) {
    bitmap.close();
    return { bitmap: null, height, width };
  }
  const scale = Math.min(1, bitmapMaxSide / Math.max(width, height));
  if (scale === 1) return { bitmap, height, width };
  const scaled = await createImageBitmap(bitmap, {
    resizeHeight: Math.max(1, Math.round(height * scale)),
    resizeQuality: "high",
    resizeWidth: Math.max(1, Math.round(width * scale)),
  });
  bitmap.close();
  return { bitmap: scaled, height, width };
}

function releaseImage(image: CollectedImage) {
  URL.revokeObjectURL(image.url);
  image.bitmap?.close();
}

/**
 * Keeps the images a tool works on: decodes added files to learn their size, rejects files that
 * are not images or fail to decode, and releases object URLs and bitmaps when images leave.
 */
export function useImageCollection({ bitmapMaxSide, maxFiles }: ImageCollectionOptions) {
  const [images, setImages] = useState<CollectedImage[]>([]);
  const [notice, setNotice] = useState<ImageCollectionNotice | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const imagesRef = useRef<CollectedImage[]>([]);

  useEffect(
    function trackImages() {
      imagesRef.current = images;
    },
    [images],
  );

  useEffect(function releaseOnUnmount() {
    return function releaseAll() {
      for (const image of imagesRef.current) releaseImage(image);
    };
  }, []);

  async function add(files: readonly File[], replace = false) {
    const candidates = files.filter(isImageFile);
    let rejected = files.length - candidates.length;
    const room = replace ? maxFiles : Math.max(0, maxFiles - images.length);
    const accepted = candidates.slice(0, room);
    const skippedOverLimit = candidates.length - accepted.length;
    setPendingCount(accepted.length);
    const decoded: CollectedImage[] = [];

    async function decodeFrom(index: number): Promise<void> {
      const file = accepted[index];
      if (!file) return;
      try {
        const { bitmap, height, width } = await decodeImage(file, bitmapMaxSide);
        decoded.push({
          bitmap,
          file,
          height,
          id: crypto.randomUUID(),
          url: URL.createObjectURL(file),
          width,
        });
      } catch {
        rejected += 1;
      }
      setPendingCount(function countDown(count) {
        return Math.max(0, count - 1);
      });
      return decodeFrom(index + 1);
    }

    await decodeFrom(0);
    setNotice(rejected > 0 || skippedOverLimit > 0 ? { rejected, skippedOverLimit } : null);
    setImages(function appendImages(current) {
      if (replace) {
        for (const image of current) releaseImage(image);
        return decoded;
      }
      const remaining = Math.max(0, maxFiles - current.length);
      for (const image of decoded.slice(remaining)) releaseImage(image);
      return current.concat(decoded.slice(0, remaining));
    });
    return decoded;
  }

  function remove(id: string) {
    setImages(function removeImage(current) {
      const removed = current.find(function matches(image) {
        return image.id === id;
      });
      if (removed) releaseImage(removed);
      return current.filter(function keep(image) {
        return image.id !== id;
      });
    });
  }

  function move(fromIndex: number, toIndex: number) {
    setImages(function reorder(current) {
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= current.length ||
        toIndex >= current.length
      ) {
        return current;
      }
      const next = [...current];
      const [moved] = next.splice(fromIndex, 1);
      if (moved) next.splice(toIndex, 0, moved);
      return next;
    });
  }

  function clear() {
    setImages(function releaseCurrent(current) {
      for (const image of current) releaseImage(image);
      return [];
    });
    setNotice(null);
  }

  return { add, clear, images, isLoading: pendingCount > 0, move, notice, pendingCount, remove };
}
