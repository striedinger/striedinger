const winAnsiExtraCodePoints = new Set([
  0x20_ac, 0x20_1a, 0x01_92, 0x20_1e, 0x20_26, 0x20_20, 0x20_21, 0x02_c6, 0x20_30, 0x01_60, 0x20_39,
  0x01_52, 0x01_7d, 0x20_18, 0x20_19, 0x20_1c, 0x20_1d, 0x20_22, 0x20_13, 0x20_14, 0x02_dc, 0x21_22,
  0x01_61, 0x20_3a, 0x01_53, 0x01_7e, 0x01_78,
]);

/**
 * Whether the standard PDF fonts (Helvetica, Times, Courier) can draw every character, which
 * holds for Western European text in the Windows-1252 character set. Line breaks are allowed.
 */
export function isWinAnsiText(text: string) {
  for (const character of text) {
    const codePoint = character.codePointAt(0) ?? 0;
    const isAllowed =
      codePoint === 0x0a ||
      codePoint === 0x0d ||
      (codePoint >= 0x20 && codePoint <= 0x7e) ||
      (codePoint >= 0xa0 && codePoint <= 0xff) ||
      winAnsiExtraCodePoints.has(codePoint);
    if (!isAllowed) return false;
  }
  return true;
}
