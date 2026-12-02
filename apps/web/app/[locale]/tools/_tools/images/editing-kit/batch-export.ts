import { createZip } from "../../../../../../lib/tools/create-zip";

/** The most images a batch tool accepts at once, to bound memory. */
export const maxBatchImages = 30;

export interface ImageFileItem {
  file: File;
  id: string;
}

/** Wraps chosen files for a batch list, keeping only images and the batch limit. */
export function createImageFileItems(existingCount: number, files: readonly File[]) {
  return files
    .filter(function isImage(file) {
      return file.type.startsWith("image/");
    })
    .slice(0, Math.max(0, maxBatchImages - existingCount))
    .map(function createItem(file): ImageFileItem {
      return { file, id: crypto.randomUUID() };
    });
}

/**
 * Renders and encodes images one at a time, so only one full-resolution image is in memory,
 * then bundles them into a ZIP archive.
 */
export async function exportImagesAsZip(
  items: readonly ImageFileItem[],
  render: (item: ImageFileItem) => Promise<{ blob: Blob; name: string }>,
  onProgress?: (completed: number) => void,
) {
  const entries: { data: Blob; name: string }[] = [];
  for (const item of items) {
    // oxlint-disable-next-line no-await-in-loop -- One full-resolution image at a time bounds memory.
    const { blob, name } = await render(item);
    entries.push({ data: blob, name });
    onProgress?.(entries.length);
  }
  return createZip(entries);
}
