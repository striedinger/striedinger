import { downloadBlob } from "../../../../../../lib/download-blob";
import { addFileNameSuffix } from "../../../../../../lib/tools/file-names";

export interface PdfOutput {
  readonly blob: Blob;
  readonly bytes: Readonly<Uint8Array>;
  readonly name: string;
}

export function createPdfOutput(
  bytes: Readonly<Uint8Array>,
  sourceName: string,
  suffix: string,
): PdfOutput {
  const name = addFileNameSuffix(
    /\.pdf$/iu.test(sourceName) ? sourceName : `${sourceName}.pdf`,
    suffix,
  );
  return { blob: new Blob([new Uint8Array(bytes)], { type: "application/pdf" }), bytes, name };
}

export function downloadPdfOutput(output: PdfOutput) {
  downloadBlob(output.blob, output.name);
}
