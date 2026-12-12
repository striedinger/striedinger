import { base32ToBytes, bytesToBase32 } from "../shared/byte-encoding";

export const otpAlgorithms = ["SHA-1", "SHA-256", "SHA-512"] as const;

export type OtpAlgorithm = (typeof otpAlgorithms)[number];

export interface OtpSettings {
  readonly algorithm: OtpAlgorithm;
  readonly digits: 6 | 8;
  readonly period: number;
}

export interface OtpAccount extends OtpSettings {
  readonly account: string;
  readonly issuer: string;
  readonly secret: string;
}

export async function generateHotp(
  secret: Readonly<Uint8Array<ArrayBuffer>>,
  counter: number,
  digits: number,
  algorithm: OtpAlgorithm,
) {
  const key = await crypto.subtle.importKey(
    "raw",
    secret,
    { name: "HMAC", hash: algorithm },
    false,
    ["sign"],
  );
  const message = new DataView(new ArrayBuffer(8));
  message.setUint32(0, Math.floor(counter / 2 ** 32));
  message.setUint32(4, counter >>> 0);
  const hmac = new Uint8Array(await crypto.subtle.sign("HMAC", key, message.buffer));
  const offset = (hmac.at(-1) ?? 0) & 0x0f;
  const binary =
    (((hmac[offset] ?? 0) & 0x7f) << 24) |
    ((hmac[offset + 1] ?? 0) << 16) |
    ((hmac[offset + 2] ?? 0) << 8) |
    (hmac[offset + 3] ?? 0);
  return String(binary % 10 ** digits).padStart(digits, "0");
}

export function getTimeStep(epochSeconds: number, period: number) {
  return Math.floor(epochSeconds / period);
}

export async function verifyTotp(
  secret: Readonly<Uint8Array<ArrayBuffer>>,
  code: string,
  epochSeconds: number,
  settings: OtpSettings,
  window = 1,
): Promise<number | undefined> {
  const normalized = code.replaceAll(/\s+/gu, "");
  if (normalized.length !== settings.digits) return undefined;
  const step = getTimeStep(epochSeconds, settings.period);
  const offsets = Array.from({ length: 2 * window + 1 }, function offsetAt(_, index) {
    return index - window;
  });
  const codes = await Promise.all(
    offsets.map(function codeAtOffset(offset) {
      return generateHotp(secret, step + offset, settings.digits, settings.algorithm);
    }),
  );
  const matchIndex = codes.indexOf(normalized);
  return matchIndex === -1 ? undefined : offsets[matchIndex];
}

function toAlgorithm(value: string | null): OtpAlgorithm | undefined {
  switch ((value ?? "SHA1").toUpperCase().replace("-", "")) {
    case "SHA1":
      return "SHA-1";
    case "SHA256":
      return "SHA-256";
    case "SHA512":
      return "SHA-512";
    default:
      return undefined;
  }
}

export function parseOtpAuthUri(uri: string): OtpAccount | undefined {
  let url: URL;
  try {
    url = new URL(uri.trim());
  } catch {
    return undefined;
  }
  if (url.protocol !== "otpauth:" || url.host.toLowerCase() !== "totp") return undefined;
  const secret = (url.searchParams.get("secret") ?? "").toUpperCase().replaceAll(/[\s=]/gu, "");
  const algorithm = toAlgorithm(url.searchParams.get("algorithm"));
  const digits = Number(url.searchParams.get("digits") ?? 6);
  const period = Number(url.searchParams.get("period") ?? 30);
  if (!base32ToBytes(secret) || !algorithm || (digits !== 6 && digits !== 8)) return undefined;
  if (!Number.isInteger(period) || period < 1 || period > 3_600) return undefined;
  let label: string;
  try {
    label = decodeURIComponent(url.pathname.replace(/^\/+/u, ""));
  } catch {
    return undefined;
  }
  const separatorIndex = label.indexOf(":");
  const labelIssuer = separatorIndex === -1 ? "" : label.slice(0, separatorIndex).trim();
  const account = separatorIndex === -1 ? label : label.slice(separatorIndex + 1).trim();
  return {
    secret,
    algorithm,
    digits,
    period,
    account,
    issuer: url.searchParams.get("issuer") ?? labelIssuer,
  };
}

export function buildOtpAuthUri(account: OtpAccount) {
  const label = account.issuer
    ? `${encodeURIComponent(account.issuer)}:${encodeURIComponent(account.account)}`
    : encodeURIComponent(account.account);
  const parameters = new URLSearchParams({ secret: account.secret });
  if (account.issuer) parameters.set("issuer", account.issuer);
  parameters.set("algorithm", account.algorithm.replace("-", ""));
  parameters.set("digits", String(account.digits));
  parameters.set("period", String(account.period));
  return `otpauth://totp/${label}?${parameters.toString().replaceAll("+", "%20")}`;
}

export function createOtpSecret() {
  return bytesToBase32(crypto.getRandomValues(new Uint8Array(20)));
}
