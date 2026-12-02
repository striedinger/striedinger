import { fail, succeed, type CodecResult } from "./codec-result";

export const urlVariants = ["component", "uri", "form"] as const;
export type UrlVariant = (typeof urlVariants)[number];

/** Percent-encodes text as a URL component, a whole URI, or an HTML form value. */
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
            .replaceAll(/[!'()~]/g, function escapeReserved(character) {
              return `%${(character.codePointAt(0) ?? 0).toString(16).toUpperCase()}`;
            }),
        );
    }
  } catch {
    return fail("invalid-utf8");
  }
}

/** Decodes percent escapes; form values also turn `+` into spaces. */
export function decodeUrl(text: string, variant: UrlVariant): CodecResult {
  const source = variant === "form" ? text.replaceAll("+", " ") : text;
  try {
    return succeed(variant === "uri" ? decodeURI(source) : decodeURIComponent(source));
  } catch {
    return fail("invalid-percent");
  }
}
