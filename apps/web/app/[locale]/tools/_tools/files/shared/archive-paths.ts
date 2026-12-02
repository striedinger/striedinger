/**
 * Turns a path into a safe relative archive path: backslashes become slashes, and drive
 * letters, leading slashes, `.` and `..` segments, and control characters are dropped.
 */
export function sanitizeArchivePath(path: string) {
  return path
    .replaceAll("\\", "/")
    .replace(/^[a-z]:/i, "")
    .split("/")
    .map(function cleanSegment(segment) {
      // oxlint-disable-next-line no-control-regex -- Control characters are what this strips from archive paths.
      return segment.replaceAll(/[\u0000-\u001f]/g, "").trim();
    })
    .filter(function isSafeSegment(segment) {
      return segment !== "" && segment !== "." && segment !== "..";
    })
    .join("/");
}

/**
 * Whether an archive entry would land outside the folder it is extracted to: an absolute
 * path, a drive letter, or a `..` segment.
 */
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
