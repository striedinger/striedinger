import { MATROSKA, MP4, QTFF, WEBM } from "mediabunny";

export const videoInputFormats = [MP4, QTFF, WEBM, MATROSKA];

export function isLocationTag(key: string) {
  return /xyz|loci|location|iso6709/iu.test(key);
}
