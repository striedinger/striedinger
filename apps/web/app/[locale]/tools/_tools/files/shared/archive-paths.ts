export function sanitizeArchivePath(path: string) {
  return path
    .replaceAll("\\", "/")
    .replace(/^[a-z]:/i, "")
    .split("/")
    .map(function cleanSegment(segment) {
      // oxlint-disable-next-line no-control-regex
      return segment.replaceAll(/[\u0000-\u001f]/g, "").trim();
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
    /^[a-z]:/i.test(normalized) ||
    normalized.split("/").some(function isParentSegment(segment) {
      return segment === "..";
    })
  );
}
