import type { BarcodeError, BarcodeFormat } from "./barcode-encoders";
import type { BarcodeGeneratorMessageKey } from "./barcode-generator-messages";

export const barcodeFormatNames = {
  code128: "Code 128",
  code39: "Code 39",
  ean13: "EAN-13",
  ean8: "EAN-8",
  upca: "UPC-A",
  itf14: "ITF-14",
} as const satisfies Record<BarcodeFormat, string>;

export const barcodeHintKeys = {
  code128: "Letters, digits, and symbols",
  code39: "A–Z, 0–9, space, and - . $ / + %",
  ean13: "12 digits, or 13 with the check digit",
  ean8: "7 digits, or 8 with the check digit",
  upca: "11 digits, or 12 with the check digit",
  itf14: "13 digits, or 14 with the check digit",
} as const satisfies Record<BarcodeFormat, BarcodeGeneratorMessageKey>;

/** The message for an encoding error, which depends on the symbology for invalid characters. */
export function getBarcodeErrorKey(
  format: BarcodeFormat,
  error: BarcodeError,
): BarcodeGeneratorMessageKey {
  switch (error) {
    case "empty":
      return "Enter a value to create a barcode.";
    case "digitsOnly":
      return "Use digits only.";
    case "invalidCharacters":
      return format === "code39"
        ? "Code 39 supports A–Z, 0–9, space, and - . $ / + %."
        : "Code 128 supports ASCII letters, digits, and symbols only.";
    case "invalidLength":
      return "This value has the wrong number of digits.";
    case "invalidCheckDigit":
      return "The check digit doesn’t match. Remove it to have it calculated.";
    case "tooLong":
      return "This value is too long.";
  }
}
