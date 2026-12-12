export function normalizeOtpSecret(secret: string) {
  return secret.toUpperCase().replaceAll(/[\s=-]/gu, "");
}
