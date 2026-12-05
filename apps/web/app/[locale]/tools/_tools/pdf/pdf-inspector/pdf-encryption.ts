/** What an encrypted PDF lets readers do without the owner password. */
export interface PdfPermissions {
  annotate: boolean;
  assemble: boolean;
  copy: boolean;
  copyForAccessibility: boolean;
  fillForms: boolean;
  modify: boolean;
  print: boolean;
  printHighQuality: boolean;
}

function hasBit(permissions: number, bit: number) {
  return (permissions & (1 << (bit - 1))) !== 0;
}

/**
 * Decodes the `/P` permission flags of a standard security handler. Revision 2 has only the
 * first four flags, which also govern forms, accessibility, assembly, and print quality.
 */
export function decodePdfPermissions(permissions: number, revision: number): PdfPermissions {
  const print = hasBit(permissions, 3);
  const modify = hasBit(permissions, 4);
  const copy = hasBit(permissions, 5);
  const annotate = hasBit(permissions, 6);
  if (revision < 3) {
    return {
      annotate,
      assemble: modify,
      copy,
      copyForAccessibility: copy,
      fillForms: annotate,
      modify,
      print,
      printHighQuality: print,
    };
  }
  return {
    annotate,
    assemble: hasBit(permissions, 11),
    copy,
    copyForAccessibility: hasBit(permissions, 10),
    fillForms: hasBit(permissions, 9),
    modify,
    print,
    printHighQuality: print && hasBit(permissions, 12),
  };
}

interface PdfEncryptionDictionary {
  /** `/CFM` of the standard crypt filter, for version 4 and later. */
  cryptFilterMethod: string | undefined;
  filter: string;
  keyLength: number | undefined;
  version: number;
}

/** Names the cipher an encryption dictionary uses, such as `AES-256` or `RC4 40-bit`. */
export function describePdfEncryption({
  cryptFilterMethod,
  filter,
  keyLength,
  version,
}: PdfEncryptionDictionary) {
  if (filter !== "Standard") return filter;
  if (version >= 5 || cryptFilterMethod === "AESV3") return "AES-256";
  if (cryptFilterMethod === "AESV2") return "AES-128";
  if (version === 1) return "RC4 40-bit";
  return `RC4 ${keyLength ?? 128}-bit`;
}
