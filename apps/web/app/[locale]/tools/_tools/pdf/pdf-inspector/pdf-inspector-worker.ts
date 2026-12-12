import { inspectPdf, type PdfInspection } from "./inspect-pdf";

export interface PdfInspectorRequest {
  bytes: Uint8Array;
  originalBytes: Uint8Array;
}

export type PdfInspectorReply = { inspection: PdfInspection } | { error: true };

self.addEventListener(
  "message",
  function handleInspectRequest(event: MessageEvent<PdfInspectorRequest>) {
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
