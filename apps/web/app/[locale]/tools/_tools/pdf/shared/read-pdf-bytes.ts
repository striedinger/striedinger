/** Thrown when a PDF needs a password to open, or the password given is wrong. */
export class PdfPasswordError extends Error {
  override name = "PdfPasswordError";
}

const encryptMarker = new TextEncoder().encode("/Encrypt");

/** Whether a file looks like a PDF by its type or extension. */
export function isPdfFile(file: File) {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}

/**
 * Reads a PDF into bytes that pdf.js and pdf-lib can both open without a password. Encrypted
 * documents are decrypted on this device with qpdf, so every later step works on plain bytes
 * and pdf-lib, which cannot decrypt, can still edit them.
 *
 * @throws {PdfPasswordError} when the document needs a password and `password` is missing or wrong.
 */
export async function readPdfBytes(file: File, password = ""): Promise<Uint8Array> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!hasEncryptionDictionary(bytes)) return bytes;
  const { unlockPdf } = await import("../../../../pdf/process-pdf");
  try {
    const unlocked = await unlockPdf(file, password);
    return new Uint8Array(await unlocked.arrayBuffer());
  } catch (cause) {
    if (cause instanceof Error && /password/i.test(cause.message)) {
      throw new PdfPasswordError(cause.message, { cause });
    }
    throw cause;
  }
}

/**
 * Whether PDF bytes mention an `/Encrypt` dictionary, a quick check that needs no parsing.
 * It can be wrong only for an unencrypted file that has the word in uncompressed content.
 */
export function hasEncryptionDictionary(bytes: Uint8Array) {
  return containsBytes(bytes, encryptMarker);
}

function containsBytes(haystack: Uint8Array, needle: Uint8Array) {
  const [first] = needle;
  let index = haystack.indexOf(first ?? 0);
  while (index !== -1 && index <= haystack.length - needle.length) {
    let offset = 1;
    while (offset < needle.length && haystack[index + offset] === needle[offset]) offset += 1;
    if (offset === needle.length) return true;
    index = haystack.indexOf(first ?? 0, index + 1);
  }
  return false;
}
