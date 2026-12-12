export class PdfPasswordError extends Error {
  override name = "PdfPasswordError";
}

const encryptMarker = new TextEncoder().encode("/Encrypt");

export function isPdfFile(file: File) {
  return file.type === "application/pdf" || /\.pdf$/iu.test(file.name);
}

export async function readPdfBytes(file: File, password = ""): Promise<Uint8Array> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!hasEncryptionDictionary(bytes)) return bytes;
  const { unlockPdf } = await import("../../../../pdf/process-pdf");
  try {
    const unlocked = await unlockPdf(file, password);
    return new Uint8Array(await unlocked.arrayBuffer());
  } catch (cause) {
    if (cause instanceof Error && /password/iu.test(cause.message)) {
      throw new PdfPasswordError(cause.message, { cause });
    }
    throw cause;
  }
}

export function hasEncryptionDictionary(bytes: Readonly<Uint8Array>) {
  return containsBytes(bytes, encryptMarker);
}

function containsBytes(haystack: Readonly<Uint8Array>, needle: Readonly<Uint8Array>) {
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
