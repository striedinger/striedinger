export function toSvgDataUri(svg: string) {
  return `data:image/svg+xml,${encodeURIComponent(svg)
    .replaceAll("%20", " ")
    .replaceAll("%3D", "=")
    .replaceAll("%3A", ":")
    .replaceAll("%2F", "/")
    .replaceAll("%22", "'")}`;
}
