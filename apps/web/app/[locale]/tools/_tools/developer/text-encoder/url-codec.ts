import { fail, succeed, type CodecResult } from "./codec-result";

export const urlVariants = ["component", "uri", "form"] as const;
export type UrlVariant = (typeof urlVariants)[number];

export function encodeUrl(text: string, variant: UrlVariant): CodecResult {
  try {
    switch (variant) {
      case "component":
        return succeed(encodeURIComponent(text));
      case "uri":
        return succeed(encodeURI(text));
      case "form":
        return succeed(
          encodeURIComponent(text)
            .replaceAll("%20", "+")
            .replaceAll(/[!'()~]/gu, function escapeReserved(character) {
              return `%${(character.codePointAt(0) ?? 0).toString(16).toUpperCase()}`;
            }),
        );
      default:
        throw new RangeError("Unexpected URL variant");
    }
  } catch {
    return fail("invalid-utf8");
  }
}

export function decodeUrl(text: string, variant: UrlVariant): CodecResult {
  const source = variant === "form" ? text.replaceAll("+", " ") : text;
  try {
    return succeed(variant === "uri" ? decodeURI(source) : decodeURIComponent(source));
  } catch {
    return fail("invalid-percent");
  }
}
