export function utf16Units(codePoint: number) {
  if (codePoint <= 0xffff) return [codePoint];
  const offset = codePoint - 0x1_0000;
  return [0xd800 + (offset >>> 10), 0xdc00 + (offset & 0x3ff)];
}
