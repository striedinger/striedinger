export type PrintPermission = "none" | "low" | "full";

/** What people who open the PDF without the owner password may do. */
export interface PdfPermissions {
  annotating: boolean;
  assembly: boolean;
  copying: boolean;
  formFilling: boolean;
  modifying: boolean;
  printing: PrintPermission;
}

export const allPermissions: PdfPermissions = {
  annotating: true,
  assembly: true,
  copying: true,
  formFilling: true,
  modifying: true,
  printing: "full",
};

function flag(allowed: boolean) {
  return allowed ? "y" : "n";
}

/**
 * The qpdf options that encrypt a document with AES-256. The open (user) password may be empty,
 * which lets anyone open the file while the owner password guards the permissions.
 */
export function createEncryptionArguments(
  userPassword: string,
  ownerPassword: string,
  permissions: PdfPermissions,
) {
  return [
    "--encrypt",
    `--user-password=${userPassword}`,
    `--owner-password=${ownerPassword}`,
    "--bits=256",
    `--print=${permissions.printing}`,
    `--extract=${flag(permissions.copying)}`,
    `--modify-other=${flag(permissions.modifying)}`,
    `--annotate=${flag(permissions.annotating)}`,
    `--form=${flag(permissions.formFilling)}`,
    `--assemble=${flag(permissions.assembly)}`,
    "--",
  ];
}

/** A random owner password, for when the person sets only an open password. */
export function createRandomPassword() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCodePoint(...bytes)).replaceAll(/[+/=]/g, "");
}
