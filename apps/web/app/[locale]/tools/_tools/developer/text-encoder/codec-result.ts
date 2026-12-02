export type CodecError =
  | "invalid-percent"
  | "invalid-utf8"
  | "invalid-hex"
  | "invalid-binary"
  | "invalid-decimal"
  | "invalid-octal"
  | "invalid-escape"
  | "invalid-code-point"
  | "invalid-base32"
  | "unknown-morse"
  | "unsupported-morse"
  | "invalid-quoted-printable";

/** The outcome of encoding or decoding; `detail` lists the offending input, when useful. */
export type CodecResult =
  | { ok: true; value: string }
  | { ok: false; error: CodecError; detail?: string };

export function succeed(value: string): CodecResult {
  return { ok: true, value };
}

export function fail(error: CodecError, detail?: string): CodecResult {
  return detail === undefined ? { ok: false, error } : { ok: false, error, detail };
}

const utf8Encoder = new TextEncoder();
const strictUtf8Decoder = new TextDecoder("utf-8", { fatal: true });

export function encodeUtf8(text: string) {
  return utf8Encoder.encode(text);
}

/** Decodes bytes as UTF-8, failing on malformed sequences instead of inserting U+FFFD. */
export function decodeUtf8(bytes: Uint8Array): CodecResult {
  try {
    return succeed(strictUtf8Decoder.decode(bytes));
  } catch {
    return fail("invalid-utf8");
  }
}
