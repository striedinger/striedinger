import { runQpdf } from "./run-qpdf";

export interface PdfSource {
  readonly bytes: Readonly<Uint8Array>;
  readonly file: File;
  readonly pageCount: number;
  readonly wasEncrypted: boolean;
}

export const maximumPdfBytes = 300 * 1024 * 1024;

export async function readPdfSource(file: File, password: string): Promise<PdfSource> {
  if (file.size > maximumPdfBytes) throw new RangeError("The PDF is too large.");
  const { PDFDocument } = await import("pdf-lib");
  const original = new Uint8Array(await file.arrayBuffer());
  const probe = await PDFDocument.load(original, {
    ignoreEncryption: true,
    throwOnInvalidObject: false,
    updateMetadata: false,
  });
  if (!probe.isEncrypted) {
    return { bytes: original, file, pageCount: probe.getPageCount(), wasEncrypted: false };
  }
  const decrypted = await runQpdf(original, [
    ...(password ? [`--password=${password}`] : []),
    "--decrypt",
  ]);
  const document = await PDFDocument.load(decrypted, { updateMetadata: false });
  return { bytes: decrypted, file, pageCount: document.getPageCount(), wasEncrypted: true };
}
