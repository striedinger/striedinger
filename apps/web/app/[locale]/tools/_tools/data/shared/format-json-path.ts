export function formatJsonPath(path: ReadonlyArray<number | string>) {
  let formatted = "$";
  for (const segment of path) {
    if (typeof segment === "number") formatted += `[${segment}]`;
    else if (/^[A-Za-z_$][\w$]*$/u.test(segment)) formatted += `.${segment}`;
    else formatted += `['${segment.replaceAll("\\", "\\\\").replaceAll("'", "\\'")}']`;
  }
  return formatted;
}
