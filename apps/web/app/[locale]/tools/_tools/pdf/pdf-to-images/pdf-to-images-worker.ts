import type { PageImageRequest, RenderedPageImage } from "./render-page-images";

import { openPdfjsDocument } from "../shared/pdfjs-document";
import { preparePdfjsInWorker } from "../shared/pdfjs-worker-options";
import { renderPageImages } from "./render-page-images";

export interface PdfToImagesWorkerRequest {
  readonly bytes: Readonly<Uint8Array>;
  readonly request: PageImageRequest;
}

export const pdfToImagesMessageSource = "pdf-to-images";

export type PdfToImagesWorkerReply = { readonly source: typeof pdfToImagesMessageSource } & (
  | ({ readonly type: "image" } & RenderedPageImage)
  | { readonly type: "done" }
  | { readonly type: "error" }
);

function reply(message: DistributiveOmit<PdfToImagesWorkerReply, "source">) {
  self.postMessage({ ...message, source: pdfToImagesMessageSource }, []);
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
  function handleRenderRequest(event: { readonly data: PdfToImagesWorkerRequest }) {
    void renderInWorker(event.data);
  },
);

declare const self: Pick<Worker, "postMessage" | "addEventListener" | "removeEventListener">;
