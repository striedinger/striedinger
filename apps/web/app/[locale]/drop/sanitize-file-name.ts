const maximumFileNameLength = 255;
const fallbackFileName = "file";
const invisibleCharacters = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
const whitespaceRuns = /\s+/gu;

export function sanitizeFileName(name: string) {
  const visibleName = name.replace(invisibleCharacters, "").replace(whitespaceRuns, " ").trim();
  const truncatedName = Array.from(visibleName).slice(0, maximumFileNameLength).join("").trim();

  return truncatedName.length > 0 ? truncatedName : fallbackFileName;
}
