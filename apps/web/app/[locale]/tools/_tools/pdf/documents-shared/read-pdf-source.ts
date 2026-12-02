import { runQpdf } from "./run-qpdf";

/** A PDF opened for editing: decrypted bytes that pdf-lib and pdf.js both read. */
export interface PdfSource {
  bytes: Uint8Array;
  file: File;
  pageCount: number;
  wasEncrypted: boolean;
}

/** Files above this size are refused, so a phone does not run out of memory. */
export const maximumPdfBytes = 300 * 1024 * 1024;

/**
 * Reads a PDF and, when it is encrypted, decrypts it with qpdf using the password (an empty
 * password opens documents that only restrict permissions). Throws `PdfPasswordError` when a
 * password is needed or wrong.
 */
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
