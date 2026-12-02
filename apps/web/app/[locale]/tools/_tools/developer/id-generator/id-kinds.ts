import {
  createNanoId,
  createUlidGenerator,
  createUuidV4,
  createUuidV7Generator,
  cryptoRandomBytes,
  formatUuidText,
  type UuidFormat,
} from "./generate-ids";

export const idKinds = ["uuid-v4", "uuid-v7", "ulid", "nanoid"] as const;
export type IdKind = (typeof idKinds)[number];

export const idKindLabels: Readonly<Record<IdKind, string>> = {
  "uuid-v4": "UUID v4",
  "uuid-v7": "UUID v7",
  ulid: "ULID",
  nanoid: "Nano ID",
};

export const nanoIdAlphabets = {
  "url-safe": "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-",
  alphanumeric: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789",
  "lowercase-alphanumeric": "abcdefghijklmnopqrstuvwxyz0123456789",
  digits: "0123456789",
  hex: "0123456789abcdef",
  "no-look-alikes": "346789ABCDEFGHJKLMNPQRTUVWXYabcdefghijkmnpqrtwxyz",
} as const;

export type NanoIdAlphabet = keyof typeof nanoIdAlphabets | "custom";

export interface IdSettings {
  count: number;
  customAlphabet: string;
  kind: IdKind;
  lowercaseUlid: boolean;
  nanoIdAlphabet: NanoIdAlphabet;
  nanoIdSize: number;
  uuidFormat: UuidFormat;
}

/** The distinct characters of an alphabet, or null when there are fewer than 2 or over 256. */
export function readAlphabet(settings: IdSettings) {
  const source =
    settings.nanoIdAlphabet === "custom"
      ? settings.customAlphabet
      : nanoIdAlphabets[settings.nanoIdAlphabet];
  const characters = [...new Set(source)];
  return characters.length >= 2 && characters.length <= 256 ? characters : null;
}

/** Generates a batch of IDs; UUID v7 and ULID batches stay in order within a millisecond. */
export function generateIds(settings: IdSettings, now: number) {
  const count = Math.min(1_000, Math.max(1, Math.trunc(settings.count) || 1));
  const createUuidV7 = createUuidV7Generator(cryptoRandomBytes);
  const createUlid = createUlidGenerator(cryptoRandomBytes);
  const alphabet = readAlphabet(settings);
  const ids: string[] = [];
  for (let index = 0; index < count; index += 1) {
    switch (settings.kind) {
      case "uuid-v4":
        ids.push(formatUuidText(createUuidV4(cryptoRandomBytes), settings.uuidFormat));
        break;
      case "uuid-v7":
        ids.push(formatUuidText(createUuidV7(now), settings.uuidFormat));
        break;
      case "ulid": {
        const ulid = createUlid(now);
        ids.push(settings.lowercaseUlid ? ulid.toLowerCase() : ulid);
        break;
      }
      case "nanoid":
        if (alphabet) ids.push(createNanoId(cryptoRandomBytes, alphabet, settings.nanoIdSize));
        break;
    }
  }
  return ids;
}
