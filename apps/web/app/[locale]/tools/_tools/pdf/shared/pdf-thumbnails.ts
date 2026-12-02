import type { PDFDocumentProxy } from "pdfjs-dist";

import { canvasToBlob } from "../../../../../../lib/tools/images";
import { renderPdfPage } from "./pdfjs-document";

/** Rendering more pages at once only slows the visible ones down. */
const maximumConcurrentRenders = 2;

const cachedThumbnails = new WeakMap<PDFDocumentProxy, Map<string, string>>();
const waitingRenders: Array<() => void> = [];
let activeRenders = 0;

/**
 * Renders a page as a JPEG object URL about `width` pixels wide, at most two pages at a time.
 * Results are cached per document until `releasePdfThumbnails`; aborting the signal while the
 * page waits or renders, such as when it scrolls away, cancels it.
 */
export async function getPdfPageThumbnail(
  document: PDFDocumentProxy,
  pageNumber: number,
  width: number,
  signal: AbortSignal,
): Promise<string> {
  const key = `${pageNumber}:${width}`;
  const cached = cachedThumbnails.get(document)?.get(key);
  if (cached) return cached;
  await waitForRenderSlot(signal);
  try {
    const page = await document.getPage(pageNumber);
    try {
      const naturalWidth = page.getViewport({ scale: 1 }).width;
      const canvas = await renderPdfPage(page, { scale: width / naturalWidth, signal });
      const blob = await canvasToBlob(canvas, "image/jpeg", 0.82);
      canvas.width = 0;
      canvas.height = 0;
      signal.throwIfAborted();
      const url = URL.createObjectURL(blob);
      const documentThumbnails = cachedThumbnails.get(document) ?? new Map<string, string>();
      documentThumbnails.set(key, url);
      cachedThumbnails.set(document, documentThumbnails);
      return url;
    } finally {
      page.cleanup();
    }
  } finally {
    activeRenders -= 1;
    waitingRenders.shift()?.();
  }
}

/** Frees the cached thumbnails of a document, before destroying it. */
export function releasePdfThumbnails(document: PDFDocumentProxy) {
  for (const url of cachedThumbnails.get(document)?.values() ?? []) URL.revokeObjectURL(url);
  cachedThumbnails.delete(document);
}

function waitForRenderSlot(signal: AbortSignal) {
  return new Promise<void>(function acquireSlot(resolve, reject) {
    function start() {
      signal.removeEventListener("abort", cancel);
      if (signal.aborted) {
        waitingRenders.shift()?.();
        reject(new DOMException("The thumbnail was canceled.", "AbortError"));
        return;
      }
      activeRenders += 1;
      resolve();
    }
    function cancel() {
      const index = waitingRenders.indexOf(start);
      if (index !== -1) waitingRenders.splice(index, 1);
      reject(new DOMException("The thumbnail was canceled.", "AbortError"));
    }
    if (signal.aborted) {
      reject(new DOMException("The thumbnail was canceled.", "AbortError"));
      return;
    }
    if (activeRenders < maximumConcurrentRenders) {
      activeRenders += 1;
      resolve();
      return;
    }
    signal.addEventListener("abort", cancel, { once: true });
    waitingRenders.push(start);
  });
}
