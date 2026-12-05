const gsmBasic =
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const gsmExtension = "^{}\\[~]|€\f";

const gsmBasicSet = new Set(gsmBasic);
const gsmExtensionSet = new Set(gsmExtension);

export interface SmsMeasure {
  encoding: "GSM-7" | "UCS-2";
  /** Characters a single segment can hold in this encoding: 160 or 70. */
  singleLimit: number;
  /** Characters each part of a multipart message can hold: 153 or 67. */
  partLimit: number;
  segments: number;
  /** Units left in the last segment before another one starts. */
  remaining: number;
  /** Septets for GSM-7, where extension characters count twice, or UTF-16 code units for UCS-2. */
  units: number;
}

/**
 * Works out how a text message is encoded and how many segments it needs. Text that fits
 * the GSM 03.38 alphabet uses 7-bit encoding (160 characters, or 153 per part); anything else
 * falls back to UCS-2 (70, or 67 per part).
 */
export function measureSms(text: string): SmsMeasure {
  let septets = 0;
  let isGsm = true;
  for (const character of text) {
    if (gsmBasicSet.has(character)) septets += 1;
    else if (gsmExtensionSet.has(character)) septets += 2;
    else {
      isGsm = false;
      break;
    }
  }
  const encoding = isGsm ? "GSM-7" : "UCS-2";
  const units = isGsm ? septets : text.length;
  const singleLimit = isGsm ? 160 : 70;
  const partLimit = isGsm ? 153 : 67;
  const segments = units === 0 ? 0 : units <= singleLimit ? 1 : Math.ceil(units / partLimit);
  const capacity = segments <= 1 ? singleLimit : segments * partLimit;
  return { encoding, singleLimit, partLimit, segments, remaining: capacity - units, units };
}
