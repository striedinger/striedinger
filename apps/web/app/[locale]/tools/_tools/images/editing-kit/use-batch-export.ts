"use client";

import { useState } from "react";

import { downloadBlob } from "../../../../../../lib/download-blob";
import { exportImagesAsZip, type ImageFileItem } from "./batch-export";

export interface BatchProgress {
  done: number;
  total: number;
}

type RenderImage = (item: ImageFileItem) => Promise<{ blob: Blob; name: string }>;

/** Downloads one rendered image, or a ZIP of many, tracking progress and failure. */
export function useBatchExport() {
  const [progress, setProgress] = useState<BatchProgress | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  async function run(items: readonly ImageFileItem[], render: RenderImage, zipName: string) {
    setHasFailed(false);
    setProgress({ done: 0, total: items.length });
    try {
      const [onlyItem] = items;
      if (items.length === 1 && onlyItem) {
        const { blob, name } = await render(onlyItem);
        downloadBlob(blob, name);
      } else {
        const zip = await exportImagesAsZip(items, render, function updateProgress(done) {
          setProgress({ done, total: items.length });
        });
        downloadBlob(zip, zipName);
      }
    } catch {
      setHasFailed(true);
    } finally {
      setProgress(null);
    }
  }

  return { hasFailed, progress, run };
}
