import type { DocumentInitParameters } from "pdfjs-dist/types/src/display/api";

import { getPdfjsAssetOptions } from "./pdfjs-asset-options";

export async function openPdfDocument<ParametersType extends DocumentInitParameters>(
  parameters: Readonly<ParametersType>,
) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
      import.meta.url,
    ).toString();
  }
  return pdfjs.getDocument({ ...getPdfjsAssetOptions(pdfjs.version), ...parameters });
}
