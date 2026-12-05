/// <reference lib="webworker" />

import type { PageImageRequest, RenderedPageImage } from "./render-page-images";

import { openPdfjsDocument } from "../shared/pdfjs-document";
import { preparePdfjsInWorker } from "../shared/pdfjs-worker-options";
import { renderPageImages } from "./render-page-images";

export interface PdfToImagesWorkerRequest {
  bytes: Uint8Array;
  request: PageImageRequest;
}

/** Marks this worker's replies, as pdf.js posts its own messages from the same worker. */
export const pdfToImagesMessageSource = "pdf-to-images";

export type PdfToImagesWorkerReply = { source: typeof pdfToImagesMessageSource } & (
  | ({ type: "image" } & RenderedPageImage)
  | { type: "done" }
  | { type: "error" }
);

function reply(message: DistributiveOmit<PdfToImagesWorkerReply, "source">) {
  self.postMessage({ ...message, source: pdfToImagesMessageSource });
}

type DistributiveOmit<Value, Key extends PropertyKey> = Value extends unknown
  ? Omit<Value, Key>
  : never;

async function renderInWorker({ bytes, request }: PdfToImagesWorkerRequest) {
  try {
    const document = await openPdfjsDocument(bytes, await preparePdfjsInWorker());
    try {
      await renderPageImages(document, request, function sendImage(image) {
        reply({ type: "image", ...image });
      });
    } finally {
      await document.loadingTask.destroy();
    }
    reply({ type: "done" });
  } catch {
    reply({ type: "error" });
  }
}

self.addEventListener(
  "message",
  function handleRenderRequest(event: MessageEvent<PdfToImagesWorkerRequest>) {
    void renderInWorker(event.data);
  },
);
