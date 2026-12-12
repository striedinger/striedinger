import { inspectPdf, type PdfInspection } from "./inspect-pdf";

export interface PdfInspectorRequest {
  readonly bytes: Readonly<Uint8Array>;
  readonly originalBytes: Readonly<Uint8Array>;
}

export type PdfInspectorReply = { readonly inspection: PdfInspection } | { readonly error: true };

self.addEventListener(
  "message",
  function handleInspectRequest(event: { readonly data: PdfInspectorRequest }) {
    void replyWithInspection(event.data);
  },
);

async function replyWithInspection(request: PdfInspectorRequest) {
  try {
    const inspection = await inspectPdf(request.bytes, request.originalBytes);
    self.postMessage({ inspection } satisfies PdfInspectorReply, []);
  } catch {
    self.postMessage({ error: true } satisfies PdfInspectorReply, []);
  }
}

declare const self: Pick<Worker, "postMessage" | "addEventListener" | "removeEventListener">;
