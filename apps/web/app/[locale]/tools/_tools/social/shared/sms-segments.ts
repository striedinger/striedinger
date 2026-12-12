const gsmBasic =
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const gsmExtension = "^{}\\[~]|€\f";

const gsmBasicSet = new Set(gsmBasic);
const gsmExtensionSet = new Set(gsmExtension);

export interface SmsMeasure {
  readonly encoding: "GSM-7" | "UCS-2";
  readonly singleLimit: number;
  readonly partLimit: number;
  readonly segments: number;
  readonly remaining: number;
  readonly units: number;
}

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
