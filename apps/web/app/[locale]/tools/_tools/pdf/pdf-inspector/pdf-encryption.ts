export interface PdfPermissions {
  readonly annotate: boolean;
  readonly assemble: boolean;
  readonly copy: boolean;
  readonly copyForAccessibility: boolean;
  readonly fillForms: boolean;
  readonly modify: boolean;
  readonly print: boolean;
  readonly printHighQuality: boolean;
}

function hasBit(permissions: number, bit: number) {
  return (permissions & (1 << (bit - 1))) !== 0;
}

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
  readonly cryptFilterMethod: string | undefined;
  readonly filter: string;
  readonly keyLength: number | undefined;
  readonly version: number;
}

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
