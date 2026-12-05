/** Removes the spaces, hyphens, and padding people copy along with a Base32 secret. */
export function normalizeOtpSecret(secret: string) {
  return secret.toUpperCase().replaceAll(/[\s=-]/g, "");
}
