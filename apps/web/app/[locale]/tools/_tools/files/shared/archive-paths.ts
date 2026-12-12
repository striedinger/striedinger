export function sanitizeArchivePath(path: string) {
  return path
    .replaceAll("\\", "/")
    .replace(/^[a-z]:/iu, "")
    .split("/")
    .map(function cleanSegment(segment) {
      return Array.from(segment)
        .filter(function printable(character) {
          return (character.codePointAt(0) ?? 0) >= 32;
        })
        .join("")
        .trim();
    })
    .filter(function isSafeSegment(segment) {
      return segment !== "" && segment !== "." && segment !== "..";
    })
    .join("/");
}

export function isUnsafeArchivePath(path: string) {
  const normalized = path.replaceAll("\\", "/");
  return (
    normalized.startsWith("/") ||
    /^[a-z]:/iu.test(normalized) ||
    normalized.split("/").some(function isParentSegment(segment) {
      return segment === "..";
    })
  );
}
