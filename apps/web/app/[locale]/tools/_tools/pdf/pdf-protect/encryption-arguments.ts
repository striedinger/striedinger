export type PrintPermission = "none" | "low" | "full";

export interface PdfPermissions {
  readonly annotating: boolean;
  readonly assembly: boolean;
  readonly copying: boolean;
  readonly formFilling: boolean;
  readonly modifying: boolean;
  readonly printing: PrintPermission;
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

export function createRandomPassword() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCodePoint(...bytes)).replaceAll(/[+/=]/gu, "");
}
