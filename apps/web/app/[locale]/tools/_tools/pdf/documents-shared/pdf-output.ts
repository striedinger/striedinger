import { downloadBlob } from "../../../../../../lib/download-blob";
import { addFileNameSuffix } from "../../../../../../lib/tools/file-names";

/** A finished PDF kept in memory until the person downloads it. */
export interface PdfOutput {
  blob: Blob;
  bytes: Uint8Array;
  name: string;
}

export function createPdfOutput(bytes: Uint8Array, sourceName: string, suffix: string): PdfOutput {
  const name = addFileNameSuffix(
    /\.pdf$/i.test(sourceName) ? sourceName : `${sourceName}.pdf`,
    suffix,
  );
  return { blob: new Blob([new Uint8Array(bytes)], { type: "application/pdf" }), bytes, name };
}

export function downloadPdfOutput(output: PdfOutput) {
  downloadBlob(output.blob, output.name);
}
